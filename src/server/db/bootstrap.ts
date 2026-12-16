import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import { createPgConfig } from "@electric-sql/pglite/node-postgres";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import { seedDemoCorpus } from "@/server/ingest/seed-demo";
import { logger } from "@/server/observability/logger";
import { resetEnvCache } from "@/server/config/env";
import { setPool } from "./client";

const globalState = globalThis as typeof globalThis & {
  documentAssistantReady?: Promise<void>;
};

// Not a credential. PGlite does not authenticate, and this URL is never dialed.
const PLACEHOLDER_URL = "postgres://pglite:pglite@127.0.0.1:1/assistant";

async function postgresHasVector(url: string) {
  const pool = new pg.Pool({ connectionString: url, connectionTimeoutMillis: 4000, max: 1 });
  try {
    const client = await pool.connect();
    try {
      await client.query("create extension if not exists vector");
      const found = await client.query("select extname from pg_extension where extname = 'vector'");
      return found.rows.length > 0;
    } finally {
      client.release();
    }
  } catch {
    return false;
  } finally {
    await pool.end().catch(() => undefined);
  }
}

function pgliteDir() {
  if (process.env.DA_PGLITE_DIR) return process.env.DA_PGLITE_DIR;
  if (process.env.CURSOR_APP_ID) return "memory://";
  return path.join(process.cwd(), ".pglite");
}

function withoutDrizzleTypeParsers(config: unknown, values: unknown) {
  if (!config || typeof config !== "object" || !("text" in config) || !("types" in config)) return null;
  const types = (config as { types?: unknown }).types;
  if (Array.isArray(types)) return null;
  const rest = { ...(config as Record<string, unknown>) };
  delete rest.types;
  return { config: rest, values };
}

function patchClient(client: pg.PoolClient) {
  const query = client.query.bind(client);
  client.query = ((config: unknown, values?: unknown) => {
    const stripped = withoutDrizzleTypeParsers(config, values);
    return stripped ? query(stripped.config as never, stripped.values as never) : query(config as never, values as never);
  }) as typeof client.query;
  return client;
}

function adaptPglitePool(pool: pg.Pool) {
  const connect = pool.connect.bind(pool) as () => Promise<pg.PoolClient>;
  pool.connect = (async () => patchClient(await connect())) as typeof pool.connect;
  pool.query = (async (config: unknown, values?: unknown) => {
    const client = await pool.connect();
    try {
      return await client.query(config as never, values as never);
    } finally {
      client.release();
    }
  }) as typeof pool.query;
  return pool;
}

async function startPglite() {
  const database = new PGlite({ dataDir: pgliteDir(), extensions: { vector } });
  await database.waitReady;
  return adaptPglitePool(new pg.Pool(createPgConfig(database) as pg.PoolConfig));
}

export async function ensureDatabase() {
  if (!globalState.documentAssistantReady) {
    globalState.documentAssistantReady = prepare().catch((error: unknown) => {
      globalState.documentAssistantReady = undefined;
      throw error;
    });
  }
  await globalState.documentAssistantReady;
}

async function applySqlFiles(pool: pg.Pool) {
  await pool.query("create table if not exists schema_migrations (name text primary key)");
  const folder = path.join(process.cwd(), "drizzle");
  const files = (await readdir(folder)).filter((name) => name.endsWith(".sql")).sort();
  const done = new Set((await pool.query<{ name: string }>("select name from schema_migrations")).rows.map((row) => row.name));
  for (const file of files) {
    if (done.has(file)) continue;
    const client = await pool.connect();
    try {
      await client.query("begin");
      for (const part of (await readFile(path.join(folder, file), "utf8")).split("--> statement-breakpoint")) {
        const statement = part.trim();
        if (statement) await client.query(statement);
      }
      await client.query("insert into schema_migrations (name) values ($1)", [file]);
      await client.query("commit");
    } catch (error) {
      await client.query("rollback").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }
}

async function prepare() {
  const configured = process.env.DATABASE_URL?.trim() ?? "";
  let pool: pg.Pool;
  let embedded = false;
  if (configured && (await postgresHasVector(configured))) {
    pool = new pg.Pool({ connectionString: configured });
    logger.info({ engine: "postgres" }, "database ready");
  } else {
    if (!configured) process.env.DATABASE_URL = PLACEHOLDER_URL;
    resetEnvCache();
    pool = await startPglite();
    embedded = true;
    logger.info({ engine: "pglite" }, "embedded postgres with pgvector ready");
  }
  resetEnvCache();
  setPool(pool);
  if (embedded) await applySqlFiles(pool);
  else await migrate(drizzle(pool), { migrationsFolder: path.join(process.cwd(), "drizzle") });
  logger.info("migrations applied");
  await seedDemoCorpus();
  logger.info("demo corpus seeded");
}
