import argon2 from "argon2";
import { Router } from "express";
import { z } from "zod";
import { query, withTransaction } from "../db.js";
import {
  clearSessionCookie,
  generateSessionToken,
  hashSessionToken,
  requireAuth,
  SESSION_COOKIE_NAME,
  SESSION_TTL_MS,
  setSessionCookie,
} from "../middleware/auth.js";
import { AppError } from "../middleware/error.js";
import { authRateLimiter } from "../middleware/rateLimit.js";

const router = Router();

const authSchema = z.object({
  email: z.string().trim().toLowerCase().email("Valid email is required").max(255),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128, "Password must be at most 128 characters"),
});

router.post("/signup", authRateLimiter, async (req, res, next) => {
  try {
    const { email, password } = authSchema.parse(req.body);
    const passwordHash = await argon2.hash(password);
    const token = generateSessionToken();
    const tokenHash = hashSessionToken(token);
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

    const user = await withTransaction(async (client) => {
      const existing = await client.query<{ id: string }>(
        `SELECT id FROM users WHERE email = $1`,
        [email]
      );
      if (existing.rows.length > 0) {
        throw new AppError(409, "EMAIL_EXISTS", "An account with this email already exists.");
      }

      const inserted = await client.query<{ id: string; email: string }>(
        `INSERT INTO users (email, password_hash)
         VALUES ($1, $2)
         RETURNING id, email`,
        [email, passwordHash]
      );

      await client.query(
        `INSERT INTO sessions (token_hash, user_id, expires_at)
         VALUES ($1, $2, $3)`,
        [tokenHash, inserted.rows[0].id, expiresAt]
      );

      return inserted.rows[0];
    });

    setSessionCookie(res, token);
    res.status(201).json({ user: { id: user.id, email: user.email } });
  } catch (err) {
    next(err);
  }
});

router.post("/login", authRateLimiter, async (req, res, next) => {
  try {
    const { email, password } = authSchema.parse(req.body);
    const result = await query<{ id: string; email: string; password_hash: string }>(
      `SELECT id, email, password_hash FROM users WHERE email = $1`,
      [email]
    );

    if (result.rows.length === 0) {
      throw new AppError(401, "INVALID_CREDENTIALS", "Invalid email or password.");
    }

    const user = result.rows[0];
    const valid = await argon2.verify(user.password_hash, password);
    if (!valid) {
      throw new AppError(401, "INVALID_CREDENTIALS", "Invalid email or password.");
    }

    const token = generateSessionToken();
    const tokenHash = hashSessionToken(token);
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

    await query(
      `INSERT INTO sessions (token_hash, user_id, expires_at)
       VALUES ($1, $2, $3)`,
      [tokenHash, user.id, expiresAt]
    );

    setSessionCookie(res, token);
    res.json({ user: { id: user.id, email: user.email } });
  } catch (err) {
    next(err);
  }
});

router.post("/logout", async (req, res, next) => {
  try {
    const token = req.cookies?.[SESSION_COOKIE_NAME];
    if (token && typeof token === "string") {
      await query(`DELETE FROM sessions WHERE token_hash = $1`, [
        hashSessionToken(token),
      ]);
    }
    clearSessionCookie(res);
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

router.get("/me", requireAuth, (req, res) => {
  res.json({ user: req.user });
});

export default router;
