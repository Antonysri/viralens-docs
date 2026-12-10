import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { query, withTransaction } from "../db.js";
import { requireAuth } from "../middleware/auth.js";
import { AppError } from "../middleware/error.js";
import { MAX_PDF_BYTES, validatePdfBuffer } from "../services/extract.js";
import { wakeWorker } from "../services/worker.js";

const router = Router();
router.use(requireAuth);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_PDF_BYTES,
    files: 1,
  },
});

const uuidParamSchema = z.object({
  id: z.string().uuid("Invalid document ID"),
});

export const MAX_USER_DOCUMENTS = 15;
export const MAX_USER_STORAGE_BYTES = 50 * 1024 * 1024;

function sanitizeFilename(name: string): string {
  const base = name.replace(/[/\\]/g, "").trim();
  return base.slice(0, 180) || "document.pdf";
}

async function enforceUserUploadQuota(
  client: import("pg").PoolClient,
  userId: string,
  incomingBytes: number,
  checkDocCount: boolean
): Promise<void> {
  if (checkDocCount) {
    const countRes = await client.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM documents WHERE user_id = $1`,
      [userId]
    );
    if (Number(countRes.rows[0].cnt) >= MAX_USER_DOCUMENTS) {
      throw new AppError(
        400,
        "USER_QUOTA_EXCEEDED",
        `Upload limit reached: maximum ${MAX_USER_DOCUMENTS} documents per account. Delete an existing document first.`
      );
    }
  }

  const sizeRes = await client.query<{ total_bytes: string }>(
    `SELECT COALESCE(SUM(octet_length(v.file)), 0)::text AS total_bytes
     FROM versions v
     JOIN documents d ON d.id = v.document_id
     WHERE d.user_id = $1`,
    [userId]
  );
  const usedBytes = Number(sizeRes.rows[0].total_bytes);
  if (usedBytes + incomingBytes > MAX_USER_STORAGE_BYTES) {
    throw new AppError(
      413,
      "USER_QUOTA_EXCEEDED",
      "Account storage limit reached (50 MB max across stored PDFs). Delete an existing document to free space."
    );
  }
}

router.get("/", async (req, res, next) => {
  try {
    const userId = req.user!.id;
    const result = await query<{
      id: string;
      name: string;
      active_version_id: string | null;
      active_version_number: number | null;
      latest_version_number: number;
      latest_status: string;
      latest_error: string | null;
      latest_attempts: number;
      created_at: string;
    }>(
      `SELECT d.id,
              d.name,
              d.active_version_id,
              av.number AS active_version_number,
              lv.number AS latest_version_number,
              lv.status AS latest_status,
              CASE WHEN lv.status = 'failed' THEN lv.error ELSE NULL END AS latest_error,
              lv.attempts AS latest_attempts,
              d.created_at
       FROM documents d
       LEFT JOIN versions av ON av.id = d.active_version_id
       JOIN LATERAL (
         SELECT number, status, error, attempts
         FROM versions v
         WHERE v.document_id = d.id
         ORDER BY v.number DESC
         LIMIT 1
       ) lv ON true
       WHERE d.user_id = $1
       ORDER BY d.created_at DESC`,
      [userId]
    );

    res.json({ documents: result.rows });
  } catch (err) {
    next(err);
  }
});

router.post("/", upload.single("file"), async (req, res, next) => {
  try {
    const userId = req.user!.id;
    const file = req.file;
    if (!file) {
      throw new AppError(400, "MISSING_FILE", "Please attach a PDF file.");
    }

    await validatePdfBuffer(file.buffer);
    const name = sanitizeFilename(file.originalname);

    const created = await withTransaction(async (client) => {
      await enforceUserUploadQuota(client, userId, file.buffer.length, true);

      const docRes = await client.query<{ id: string; name: string; created_at: string }>(
        `INSERT INTO documents (user_id, name)
         VALUES ($1, $2)
         RETURNING id, name, created_at`,
        [userId, name]
      );
      const doc = docRes.rows[0];

      const verRes = await client.query<{ id: string; number: number; status: string }>(
        `INSERT INTO versions (document_id, number, status, file)
         VALUES ($1, 1, 'queued', $2)
         RETURNING id, number, status`,
        [doc.id, file.buffer]
      );

      return {
        id: doc.id,
        name: doc.name,
        created_at: doc.created_at,
        version: verRes.rows[0],
      };
    });

    wakeWorker();
    res.status(201).json({ document: created });
  } catch (err) {
    next(err);
  }
});

router.post("/:id/versions", upload.single("file"), async (req, res, next) => {
  try {
    const userId = req.user!.id;
    const { id: documentId } = uuidParamSchema.parse(req.params);
    const file = req.file;
    if (!file) {
      throw new AppError(400, "MISSING_FILE", "Please attach a PDF file.");
    }

    await validatePdfBuffer(file.buffer);

    const created = await withTransaction(async (client) => {
      const docRes = await client.query<{ id: string; name: string }>(
        `SELECT id, name FROM documents WHERE id = $1 AND user_id = $2 FOR UPDATE`,
        [documentId, userId]
      );
      if (docRes.rows.length === 0) {
        throw new AppError(404, "NOT_FOUND", "Document not found.");
      }

      await enforceUserUploadQuota(client, userId, file.buffer.length, false);

      const maxRes = await client.query<{ max_num: number }>(
        `SELECT COALESCE(MAX(number), 0) AS max_num FROM versions WHERE document_id = $1`,
        [documentId]
      );
      const nextNum = Number(maxRes.rows[0].max_num) + 1;

      const verRes = await client.query<{ id: string; number: number; status: string }>(
        `INSERT INTO versions (document_id, number, status, file)
         VALUES ($1, $2, 'queued', $3)
         RETURNING id, number, status`,
        [documentId, nextNum, file.buffer]
      );

      return {
        documentId,
        version: verRes.rows[0],
      };
    });

    wakeWorker();
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

router.get("/:id/file", async (req, res, next) => {
  try {
    const userId = req.user!.id;
    const { id: documentId } = uuidParamSchema.parse(req.params);

    const result = await query<{ name: string; file: Buffer }>(
      `SELECT d.name, v.file
       FROM documents d
       JOIN versions v ON v.id = d.active_version_id
       WHERE d.id = $1 AND d.user_id = $2`,
      [documentId, userId]
    );

    if (result.rows.length === 0) {
      throw new AppError(404, "NOT_FOUND", "Active document file not found.");
    }

    const { name, file } = result.rows[0];
    const safeHeaderName = name.replace(/["\r\n]/g, "_");
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename="${safeHeaderName}"`);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.send(file);
  } catch (err) {
    next(err);
  }
});

router.delete("/:id", async (req, res, next) => {
  try {
    const userId = req.user!.id;
    const { id: documentId } = uuidParamSchema.parse(req.params);

    await withTransaction(async (client) => {
      const check = await client.query<{ id: string }>(
        `SELECT id FROM documents WHERE id = $1 AND user_id = $2 FOR UPDATE`,
        [documentId, userId]
      );
      if (check.rows.length === 0) {
        throw new AppError(404, "NOT_FOUND", "Document not found.");
      }

      await client.query(
        `DELETE FROM messages WHERE id IN (SELECT message_id FROM citations WHERE document_id = $1)`,
        [documentId]
      );
      await client.query(`DELETE FROM documents WHERE id = $1`, [documentId]);
    });

    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

export default router;
