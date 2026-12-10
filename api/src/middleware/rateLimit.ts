import { rateLimit } from "express-rate-limit";
import { getEnv } from "../env.js";

const isTest = () => getEnv().NODE_ENV === "test";

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  skip: isTest,
  message: {
    error: "Too many authentication attempts. Please try again shortly.",
    code: "RATE_LIMITED",
  },
});

export const askRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  skip: isTest,
  message: {
    error: "Too many questions sent in a short window. Please wait a moment.",
    code: "RATE_LIMITED",
  },
});
