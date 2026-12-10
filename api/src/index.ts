import cookieParser from "cookie-parser";
import express from "express";
import helmet from "helmet";
import { closePool, initSchema } from "./db.js";
import { getEnv } from "./env.js";
import { requireSameOrigin } from "./middleware/auth.js";
import { errorHandler } from "./middleware/error.js";
import authRoutes from "./routes/auth.js";
import chatRoutes from "./routes/chats.js";
import documentRoutes from "./routes/documents.js";
import { startWorkerLoop, stopWorkerLoop } from "./services/worker.js";

export function createApp(): express.Express {
  const app = express();
  app.set("trust proxy", 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "same-origin" },
      contentSecurityPolicy: false,
    })
  );
  app.use(express.json({ limit: "256kb" }));
  app.use(cookieParser());
  app.use(requireSameOrigin);

  app.get("/health", (_req, res) => {
    res.json({ ok: true });
  });

  app.use("/auth", authRoutes);
  app.use("/documents", documentRoutes);
  app.use("/chats", chatRoutes);

  app.use((_req, res) => {
    res.status(404).json({ error: "Not found", code: "NOT_FOUND" });
  });

  app.use(errorHandler);
  return app;
}

async function main(): Promise<void> {
  const env = getEnv();
  await initSchema();
  const app = createApp();
  const server = app.listen(env.PORT, () => {
    console.log(`ViralLens Docs API listening on port ${env.PORT}`);
  });

  startWorkerLoop();

  const shutdown = async () => {
    stopWorkerLoop();
    server.close(async () => {
      await closePool();
      process.exit(0);
    });
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

const isEntrypoint =
  process.argv[1] &&
  import.meta.url.endsWith(process.argv[1].replace(/\\/g, "/"));

if (isEntrypoint) {
  main().catch((err) => {
    console.error("Failed to start API:", err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
