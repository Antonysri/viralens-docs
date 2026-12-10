import { query, withTransaction } from "../db.js";
import { getEnv } from "../env.js";
import { chunkPages } from "./chunk.js";
import { extractDocumentPages, mapWithConcurrency } from "./extract.js";
import { getGemini } from "./gemini.js";

export interface VersionJob {
  id: string;
  document_id: string;
  number: number;
  status: string;
  file: Buffer;
  attempts: number;
}

let workerTimer: NodeJS.Timeout | null = null;
let workerRunning = false;
let wakeRequested = false;

export async function claimNextJob(): Promise<VersionJob | null> {
  const result = await query<VersionJob>(
    `UPDATE versions SET status = 'processing', locked_at = now(), attempts = attempts + 1
     WHERE id = (
       SELECT id FROM versions
       WHERE attempts < 3
         AND (
           status = 'queued'
           OR (status = 'processing' AND locked_at < now() - interval '10 minutes')
         )
       ORDER BY created_at ASC
       FOR UPDATE SKIP LOCKED
       LIMIT 1
     )
     RETURNING id, document_id, number, status, file, attempts`
  );
  return result.rows[0] ?? null;
}

export async function processVersionJob(job: VersionJob): Promise<void> {
  try {
    const docRes = await query<{ user_id: string; name: string }>(
      `SELECT user_id, name FROM documents WHERE id = $1`,
      [job.document_id]
    );
    if (docRes.rows.length === 0) {
      // Document was deleted while worker was picking up the job.
      return;
    }

    const { user_id: userId, name: docName } = docRes.rows[0];
    const pages = await extractDocumentPages(job.file);
    const chunks = chunkPages(pages);

    if (chunks.length === 0) {
      throw new Error("No extractable text was found in this PDF.");
    }

    const gemini = getGemini();
    const embeddings = await mapWithConcurrency(chunks, 4, async (chunk) =>
      gemini.embedDocumentChunk(docName, chunk.content)
    );

    await withTransaction(async (client) => {
      const lockedDoc = await client.query<{ active_version_id: string | null }>(
        `SELECT active_version_id FROM documents WHERE id = $1 FOR UPDATE`,
        [job.document_id]
      );
      if (lockedDoc.rows.length === 0) {
        // Document deleted mid-flight; transaction rollback leaves zero orphaned rows.
        return;
      }

      const lockedVersion = await client.query<{ id: string }>(
        `SELECT id FROM versions WHERE id = $1 FOR UPDATE`,
        [job.id]
      );
      if (lockedVersion.rows.length === 0) {
        return;
      }

      const currentActiveId = lockedDoc.rows[0].active_version_id;
      let currentActiveNumber = 0;
      if (currentActiveId) {
        const activeVerRes = await client.query<{ number: number }>(
          `SELECT number FROM versions WHERE id = $1`,
          [currentActiveId]
        );
        currentActiveNumber = activeVerRes.rows[0]?.number ?? 0;
      }

      // Only publish if this version is newer than the currently active version.
      if (currentActiveId && job.number <= currentActiveNumber) {
        await client.query(`DELETE FROM versions WHERE id = $1`, [job.id]);
        return;
      }

      for (let i = 0; i < chunks.length; i += 1) {
        const vecLiteral = `[${embeddings[i].join(",")}]`;
        await client.query(
          `INSERT INTO chunks (version_id, user_id, page, content, embedding)
           VALUES ($1, $2, $3, $4, $5::vector)`,
          [job.id, userId, chunks[i].page, chunks[i].content, vecLiteral]
        );
      }

      await client.query(
        `UPDATE versions SET status = 'ready', error = NULL, locked_at = NULL WHERE id = $1`,
        [job.id]
      );
      await client.query(
        `UPDATE documents SET active_version_id = $1 WHERE id = $2`,
        [job.id, job.document_id]
      );

      if (currentActiveId) {
        await client.query(
          `UPDATE messages SET outdated = true
           WHERE id IN (SELECT message_id FROM citations WHERE document_id = $1)`,
          [job.document_id]
        );
        await client.query(
          `DELETE FROM versions WHERE document_id = $1 AND id <> $2`,
          [job.document_id, job.id]
        );
      }
    });
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : "Processing failed";
    const isUnrecoverable =
      errorMsg.includes("No extractable text") ||
      errorMsg.includes("Invalid PDF") ||
      errorMsg.includes("Failed to parse PDF");
    const nextStatus = job.attempts >= 3 || isUnrecoverable ? "failed" : "queued";

    await query(
      `UPDATE versions SET status = $2, error = $3, locked_at = NULL WHERE id = $1`,
      [job.id, nextStatus, errorMsg.slice(0, 500)]
    ).catch(() => {});
  }
}

export async function runWorkerOnce(): Promise<boolean> {
  const job = await claimNextJob();
  if (!job) return false;
  await processVersionJob(job);
  return true;
}

async function tick(): Promise<void> {
  if (workerRunning) {
    wakeRequested = true;
    return;
  }
  workerRunning = true;
  try {
    do {
      wakeRequested = false;
      while (await runWorkerOnce()) {
        // Keep draining queued jobs.
      }
    } while (wakeRequested);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Worker tick failed";
    console.error("[worker:error]", msg);
  } finally {
    workerRunning = false;
  }
}

export function wakeWorker(): void {
  if (getEnv().NODE_ENV === "test") return;
  void tick();
}

export function startWorkerLoop(intervalMs = 2000): void {
  if (workerTimer) return;
  workerTimer = setInterval(() => {
    void tick();
  }, intervalMs);
  void tick();
}

export function stopWorkerLoop(): void {
  if (workerTimer) {
    clearInterval(workerTimer);
    workerTimer = null;
  }
}
