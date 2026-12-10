import { query, withTransaction } from "../db.js";
import { getGemini } from "./gemini.js";
import { retrieveHybridChunks } from "./retrieve.js";
import { SourceEntry, VerifiedClaim, verifyClaims } from "./verify.js";

export const REFUSAL_MESSAGE = "I couldn't find this in your documents.";

class VersionConflictError extends Error {}

export interface CitationDTO {
  id: number;
  documentId: string;
  documentName: string;
  versionNumber: number;
  page: number;
  quote: string;
}

export interface AnswerMessageDTO {
  id: string;
  role: "user" | "assistant";
  content: string;
  outdated: boolean;
  incomplete: boolean;
  createdAt: string;
  citations: CitationDTO[];
}

export interface AskResult {
  userMessage: AnswerMessageDTO;
  assistantMessage: AnswerMessageDTO;
}

function sanitizeOutputText(text: string): string {
  // Strip any accidental markdown image/link syntax as defense-in-depth
  return text
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\((https?:\/\/|\/|mailto:)[^)]*\)/gi, "$1")
    .trim();
}

export async function askChatQuestion(
  userId: string,
  chatId: string,
  question: string
): Promise<AskResult> {
  const recentRes = await query<{ role: string; content: string }>(
    `SELECT role, content
     FROM messages
     WHERE chat_id = $1 AND outdated = false
     ORDER BY created_at DESC
     LIMIT 6`,
    [chatId]
  );
  const recentHistory = [...recentRes.rows].reverse();

  const userMsgRes = await query<{ id: string; created_at: string }>(
    `INSERT INTO messages (chat_id, role, content)
     VALUES ($1, 'user', $2)
     RETURNING id, created_at`,
    [chatId, question]
  );
  const userMessage: AnswerMessageDTO = {
    id: userMsgRes.rows[0].id,
    role: "user",
    content: question,
    outdated: false,
    incomplete: false,
    createdAt: userMsgRes.rows[0].created_at,
    citations: [],
  };

  if (recentHistory.length === 0) {
    const title = question.trim().slice(0, 64) || "New conversation";
    await query(`UPDATE chats SET title = $1 WHERE id = $2 AND user_id = $3`, [
      title,
      chatId,
      userId,
    ]);
  }

  const readyCheck = await query<{ id: string }>(
    `SELECT id FROM documents WHERE user_id = $1 AND active_version_id IS NOT NULL LIMIT 1`,
    [userId]
  );
  if (readyCheck.rows.length === 0) {
    const saved = await saveAssistantResponse(chatId, REFUSAL_MESSAGE, false, [], new Map());
    return { userMessage, assistantMessage: saved };
  }

  const gemini = getGemini();
  const looksLikeFollowUp =
    recentHistory.length > 0 &&
    (question.trim().split(/\s+/).length <= 4 ||
      /\b(it|its|that|this|they|them|their|those|these|there|same|above|previous|former|latter|now|still|more|else|also)\b/i.test(
        question
      ));
  const searchQuery = looksLikeFollowUp
    ? await gemini.rewriteFollowUp(recentHistory, question)
    : question;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const queryVec = await gemini.embedQuery(searchQuery);
    const chunks = await retrieveHybridChunks(userId, queryVec, searchQuery);

    if (chunks.length === 0) {
      const saved = await saveAssistantResponse(chatId, REFUSAL_MESSAGE, false, [], new Map());
      return { userMessage, assistantMessage: saved };
    }

    const sourceMap = new Map<string, SourceEntry>();
    const promptSources = chunks.map((chunk, idx) => {
      const sourceId = `S${idx + 1}`;
      sourceMap.set(sourceId, {
        sourceId,
        documentId: chunk.document_id,
        documentName: chunk.document_name,
        versionId: chunk.version_id,
        versionNumber: chunk.version_number,
        page: chunk.page,
        content: chunk.content,
      });
      return {
        sourceId,
        documentName: chunk.document_name,
        page: chunk.page,
        content: chunk.content,
      };
    });

    const raw = await gemini.generateAnswer(searchQuery, promptSources);
    const { supported, droppedCount } = verifyClaims(raw.claims ?? [], sourceMap);

    if (!raw.found || supported.length === 0) {
      const saved = await saveAssistantResponse(chatId, REFUSAL_MESSAGE, false, [], new Map());
      return { userMessage, assistantMessage: saved };
    }

    const expectedVersions = new Map<string, string>();
    for (const claim of supported) {
      expectedVersions.set(claim.documentId, claim.versionId);
    }

    const content = supported
      .map((c) => sanitizeOutputText(c.text))
      .filter((t) => t.length > 0)
      .join("\n\n");

    try {
      const saved = await saveAssistantResponse(
        chatId,
        content || REFUSAL_MESSAGE,
        droppedCount > 0,
        content ? supported : [],
        content ? expectedVersions : new Map()
      );
      return { userMessage, assistantMessage: saved };
    } catch (err) {
      if (err instanceof VersionConflictError && attempt === 0) {
        continue;
      }
      throw err;
    }
  }

  const fallback = await saveAssistantResponse(chatId, REFUSAL_MESSAGE, false, [], new Map());
  return { userMessage, assistantMessage: fallback };
}

async function saveAssistantResponse(
  chatId: string,
  content: string,
  incomplete: boolean,
  claims: VerifiedClaim[],
  expectedVersions: Map<string, string>
): Promise<AnswerMessageDTO> {
  return withTransaction(async (client) => {
    if (expectedVersions.size > 0) {
      const docIds = Array.from(expectedVersions.keys());
      const docRows = await client.query<{ id: string; active_version_id: string | null }>(
        `SELECT id, active_version_id
         FROM documents
         WHERE id = ANY($1::uuid[])
         FOR SHARE`,
        [docIds]
      );

      if (docRows.rows.length !== docIds.length) {
        throw new VersionConflictError("Cited document no longer exists.");
      }

      const activeByDoc = new Map(
        docRows.rows.map((r) => [r.id, r.active_version_id])
      );
      for (const [docId, expectedVerId] of expectedVersions.entries()) {
        if (activeByDoc.get(docId) !== expectedVerId) {
          throw new VersionConflictError("Document active version changed during answer.");
        }
      }
    }

    const msgRes = await client.query<{ id: string; created_at: string }>(
      `INSERT INTO messages (chat_id, role, content, incomplete)
       VALUES ($1, 'assistant', $2, $3)
       RETURNING id, created_at`,
      [chatId, content, incomplete]
    );

    const messageId = msgRes.rows[0].id;
    const citations: CitationDTO[] = [];

    for (const claim of claims) {
      const citRes = await client.query<{ id: number }>(
        `INSERT INTO citations (message_id, document_id, version_number, page, quote)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id`,
        [messageId, claim.documentId, claim.versionNumber, claim.page, claim.quote]
      );
      citations.push({
        id: Number(citRes.rows[0].id),
        documentId: claim.documentId,
        documentName: claim.documentName,
        versionNumber: claim.versionNumber,
        page: claim.page,
        quote: claim.quote,
      });
    }

    return {
      id: messageId,
      role: "assistant",
      content,
      outdated: false,
      incomplete,
      createdAt: msgRes.rows[0].created_at,
      citations,
    };
  });
}
