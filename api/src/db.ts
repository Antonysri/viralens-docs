import { Pool, PoolClient, QueryResult, QueryResultRow } from "pg";
import fs from "node:fs";
import path from "node:path";
import { getEnv } from "./env.js";

let pool: Pool | null = null;

export function getPool(): Pool {
  if (!pool) {
    const env = getEnv();
    const needsSsl =
      env.DATABASE_URL.includes("sslmode=require") ||
      env.DATABASE_URL.includes(".neon.tech");
    pool = new Pool({
      connectionString: env.DATABASE_URL,
      ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
      max: 15,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 15_000,
    });
  }
  return pool;
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params?: unknown[]
): Promise<QueryResult<T>> {
  return getPool().query<T>(text, params);
}

export async function withTransaction<T>(
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function initSchema(): Promise<void> {
  const schemaPath = path.resolve(
    path.dirname(new URL(import.meta.url).pathname),
    "schema.sql"
  );
  const sql = fs.readFileSync(schemaPath, "utf8");
  await getPool().query(sql);
}

export async function closePool(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
  }
}
