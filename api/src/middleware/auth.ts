import crypto from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { query } from "../db.js";
import { getEnv } from "../env.js";

export const SESSION_COOKIE_NAME = "vl_session";
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export interface AuthenticatedUser {
  id: string;
  email: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString("hex");
}

export function hashSessionToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function setSessionCookie(res: Response, token: string): void {
  const env = getEnv();
  const isHttps = env.APP_ORIGIN.startsWith("https://");
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: env.NODE_ENV === "production" && isHttps,
    maxAge: SESSION_TTL_MS,
    path: "/",
  });
}

export function clearSessionCookie(res: Response): void {
  const env = getEnv();
  const isHttps = env.APP_ORIGIN.startsWith("https://");
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: "lax",
    secure: env.NODE_ENV === "production" && isHttps,
    path: "/",
  });
}

export function requireSameOrigin(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") {
    next();
    return;
  }

  const secFetchSite = req.get("sec-fetch-site");
  if (secFetchSite && secFetchSite === "cross-site") {
    res.status(403).json({ error: "Cross-site requests are forbidden.", code: "FORBIDDEN_ORIGIN" });
    return;
  }

  const origin = req.get("origin");
  if (origin) {
    const allowedOrigin = new URL(getEnv().APP_ORIGIN).origin;
    if (origin !== allowedOrigin) {
      res.status(403).json({ error: "Invalid request origin.", code: "FORBIDDEN_ORIGIN" });
      return;
    }
  }

  next();
}

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const token = req.cookies?.[SESSION_COOKIE_NAME];
    if (!token || typeof token !== "string") {
      res.status(401).json({ error: "Authentication required.", code: "UNAUTHORIZED" });
      return;
    }

    const tokenHash = hashSessionToken(token);
    const result = await query<{ user_id: string; email: string }>(
      `SELECT s.user_id, u.email
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = $1 AND s.expires_at > now()`,
      [tokenHash]
    );

    if (result.rows.length === 0) {
      res.status(401).json({ error: "Session expired or invalid.", code: "UNAUTHORIZED" });
      return;
    }

    req.user = {
      id: result.rows[0].user_id,
      email: result.rows[0].email,
    };
    next();
  } catch (err) {
    next(err);
  }
}
