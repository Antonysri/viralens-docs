import type { NextFunction, Request, Response } from "express";
import multer from "multer";
import { ZodError } from "zod";

export class AppError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof AppError) {
    res.status(err.status).json({ error: err.message, code: err.code });
    return;
  }

  if (err instanceof ZodError) {
    const first = err.issues[0];
    res.status(400).json({
      error: first ? `${first.path.join(".") || "input"}: ${first.message}` : "Invalid request payload",
      code: "VALIDATION_ERROR",
    });
    return;
  }

  if (err instanceof multer.MulterError) {
    if (err.code === "LIMIT_FILE_SIZE") {
      res.status(413).json({
        error: "File exceeds the 20 MB maximum size limit.",
        code: "FILE_TOO_LARGE",
      });
      return;
    }
    res.status(400).json({ error: err.message, code: "UPLOAD_ERROR" });
    return;
  }

  const anyErr = err as { status?: number; code?: number | string; message?: string };
  const message = err instanceof Error ? err.message : "Unknown error";
  // Never log request bodies, document text, questions, or secrets.
  console.error("[api:error]", message);

  if (
    anyErr?.status === 429 ||
    anyErr?.status === 503 ||
    anyErr?.code === 429 ||
    anyErr?.code === 503 ||
    message.toLowerCase().includes("abort") ||
    message.toLowerCase().includes("timeout")
  ) {
    res.status(503).json({
      error: "AI service is temporarily busy. Please try asking again in a few seconds.",
      code: "AI_BUSY",
    });
    return;
  }

  res.status(500).json({ error: "Internal server error", code: "INTERNAL_ERROR" });
}
