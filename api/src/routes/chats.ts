import { Router } from "express";
import { z } from "zod";
import { query } from "../db.js";
import { requireAuth } from "../middleware/auth.js";
import { AppError } from "../middleware/error.js";
import { askRateLimiter } from "../middleware/rateLimit.js";
import { askChatQuestion, CitationDTO } from "../services/answer.js";

const router = Router();
router.use(requireAuth);

const chatIdSchema = z.object({
  id: z.string().uuid("Invalid chat ID"),
});

const askSchema = z.object({
  question: z
    .string()
    .trim()
    .min(1, "Please enter a question.")
    .max(2000, "Question is too long (max 2,000 characters)."),
});

router.get("/", async (req, res, next) => {
  try {
    const userId = req.user!.id;
    const result = await query<{ id: string; title: string; created_at: string }>(
      `SELECT id, title, created_at
       FROM chats
       WHERE user_id = $1
       ORDER BY created_at DESC`,
      [userId]
    );
    res.json({ chats: result.rows });
  } catch (err) {
    next(err);
  }
});

router.post("/", async (req, res, next) => {
  try {
    const userId = req.user!.id;
    const result = await query<{ id: string; title: string; created_at: string }>(
      `INSERT INTO chats (user_id)
       VALUES ($1)
       RETURNING id, title, created_at`,
      [userId]
    );
    res.status(201).json({ chat: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

router.get("/:id/messages", async (req, res, next) => {
  try {
    const userId = req.user!.id;
    const { id: chatId } = chatIdSchema.parse(req.params);

    const chatCheck = await query<{ id: string; title: string }>(
      `SELECT id, title FROM chats WHERE id = $1 AND user_id = $2`,
      [chatId, userId]
    );
    if (chatCheck.rows.length === 0) {
      throw new AppError(404, "NOT_FOUND", "Chat not found.");
    }

    const msgRes = await query<{
      id: string;
      role: "user" | "assistant";
      content: string;
      outdated: boolean;
      incomplete: boolean;
      created_at: string;
    }>(
      `SELECT id, role, content, outdated, incomplete, created_at
       FROM messages
       WHERE chat_id = $1
       ORDER BY created_at ASC`,
      [chatId]
    );

    const msgIds = msgRes.rows.map((m) => m.id);
    const citationsByMsg = new Map<string, CitationDTO[]>();

    if (msgIds.length > 0) {
      const citRes = await query<{
        id: string;
        message_id: string;
        document_id: string;
        document_name: string;
        version_number: number;
        page: number;
        quote: string;
      }>(
        `SELECT c.id, c.message_id, c.document_id, d.name AS document_name,
                c.version_number, c.page, c.quote
         FROM citations c
         JOIN documents d ON d.id = c.document_id
         WHERE c.message_id = ANY($1::uuid[]) AND d.user_id = $2
         ORDER BY c.id ASC`,
        [msgIds, userId]
      );

      for (const row of citRes.rows) {
        const list = citationsByMsg.get(row.message_id) ?? [];
        list.push({
          id: Number(row.id),
          documentId: row.document_id,
          documentName: row.document_name,
          versionNumber: row.version_number,
          page: row.page,
          quote: row.quote,
        });
        citationsByMsg.set(row.message_id, list);
      }
    }

    const messages = msgRes.rows.map((m) => ({
      id: m.id,
      role: m.role,
      content: m.content,
      outdated: m.outdated,
      incomplete: m.incomplete,
      createdAt: m.created_at,
      citations: citationsByMsg.get(m.id) ?? [],
    }));

    res.json({ chat: chatCheck.rows[0], messages });
  } catch (err) {
    next(err);
  }
});

router.post("/:id/messages", askRateLimiter, async (req, res, next) => {
  try {
    const userId = req.user!.id;
    const { id: chatId } = chatIdSchema.parse(req.params);
    const { question } = askSchema.parse(req.body);

    const chatCheck = await query<{ id: string }>(
      `SELECT id FROM chats WHERE id = $1 AND user_id = $2`,
      [chatId, userId]
    );
    if (chatCheck.rows.length === 0) {
      throw new AppError(404, "NOT_FOUND", "Chat not found.");
    }

    const result = await askChatQuestion(userId, chatId, question);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

export default router;
