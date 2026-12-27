import "server-only";

import { readdir, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import { createPgConfig } from "@electric-sql/pglite/node-postgres";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import { embeddedMigrations } from "./embedded-migrations";
import { cleanupExpiredDemoUsersIfDue } from "@/server/auth/demo-user";
import { seedDemoCorpus } from "@/server/ingest/seed-demo";
import { logger } from "@/server/observability/logger";
import { safeErrorFields } from "@/server/observability/safe-error";
import { resetEnvCache } from "@/server/config/env";
import { clearPool, getPool, postgresPoolConfig, setPool } from "./client";

const MIGRATION_LOCK = 87421016;

const globalState = globalThis as typeof globalThis & {
  documentAssistantReady?: Promise<void>;
  documentAssistantEngine?: "postgres" | "pglite";
};

export function databaseEngine() {
  return globalState.documentAssistantEngine;
}

export function resetDatabaseBootstrapForTests() {
  globalState.documentAssistantReady = undefined;
  globalState.documentAssistantEngine = undefined;
  clearPool();
}

// Not a credential. PGlite does not authenticate, and this URL is never dialed.
const PLACEHOLDER_URL = "postgres://embedded@127.0.0.1:1/assistant";

function withTimeout<T>(work: Promise<T>, ms: number) {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout")), ms);
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

async function postgresHasVector() {
  const pool = getPool();
  const probe = (async () => {
    const found = await pool.query("select 1 from pg_extension where extname = 'vector'");
    if (found.rows.length > 0) return true;
    await pool.query("create extension if not exists vector");
    const created = await pool.query("select 1 from pg_extension where extname = 'vector'");
    return created.rows.length > 0;
  })();
  return withTimeout(probe, 7_000);
}

function pgliteDir() {
  if (process.env.DA_PGLITE_DIR) return process.env.DA_PGLITE_DIR;
  if (process.env.NODE_ENV === "production" || process.env.CURSOR_APP_ID) return "memory://";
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
    return stripped
      ? query(stripped.config as never, stripped.values as never)
      : query(config as never, values as never);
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

async function openPglite(dataDir: string) {
  const database = new PGlite({ dataDir, extensions: { vector } });
  await database.waitReady;
  return adaptPglitePool(new pg.Pool(createPgConfig(database) as pg.PoolConfig));
}

async function startPglite() {
  const preferred = pgliteDir();
  try {
    return await openPglite(preferred);
  } catch (error) {
    if (preferred === "memory://") {
      logger.error("in-memory database failed, using a temporary directory");
      return await openPglite(path.join(os.tmpdir(), "da-pglite"));
    }
    throw error;
  }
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

async function migrationFiles() {
  try {
    const folder = path.join(process.cwd(), "drizzle");
    const names = (await readdir(folder)).filter((name) => name.endsWith(".sql")).sort();
    if (names.length > 0) {
      return await Promise.all(
        names.map(async (name) => ({ name, sql: await readFile(path.join(folder, name), "utf8") })),
      );
    }
  } catch {
    // Hosted runtime may not include the drizzle directory.
  }
  return embeddedMigrations;
}

async function drizzleJournalPresent() {
  try {
    await readFile(path.join(process.cwd(), "drizzle/meta/_journal.json"));
    return true;
  } catch {
    return false;
  }
}

async function drizzleMigrationCount(pool: pg.Pool) {
  const tables = await pool.query<{ drizzle: string | null; pub: string | null }>(
    "select to_regclass('drizzle.__drizzle_migrations') as drizzle, to_regclass('public.__drizzle_migrations') as pub",
  );
  const table = tables.rows[0]?.drizzle
    ? "drizzle.__drizzle_migrations"
    : tables.rows[0]?.pub
      ? "public.__drizzle_migrations"
      : null;
  if (!table) return 0;
  const count = await pool.query<{ count: string }>(`select count(*)::text as count from ${table}`);
  return Number(count.rows[0]?.count ?? 0);
}

async function withMigrationLock(pool: pg.Pool, work: () => Promise<void>) {
  const client = await pool.connect();
  const deadline = Date.now() + 10_000;
  try {
    await client.query("set statement_timeout = 10000");
    let locked = false;
    while (Date.now() < deadline) {
      const result = await client.query<{ locked: boolean }>("select pg_try_advisory_lock($1) as locked", [
        MIGRATION_LOCK,
      ]);
      if (result.rows[0]?.locked) {
        locked = true;
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    if (!locked) throw new Error("migration lock timeout");
    await work();
  } finally {
    await client.query("select pg_advisory_unlock($1)", [MIGRATION_LOCK]).catch(() => undefined);
    await client.query("set statement_timeout = 0").catch(() => undefined);
    client.release();
  }
}

async function applySqlFiles(pool: pg.Pool) {
  await pool.query("create table if not exists schema_migrations (name text primary key)");
  const files = await migrationFiles();
  const done = new Set(
    (await pool.query<{ name: string }>("select name from schema_migrations")).rows.map((row) => row.name),
  );
  if (done.size === 0 && (await drizzleMigrationCount(pool)) >= files.length) {
    for (const file of files) {
      await pool.query("insert into schema_migrations (name) values ($1) on conflict do nothing", [
        file.name,
      ]);
      done.add(file.name);
    }
  }
  for (const file of files) {
    if (done.has(file.name)) continue;
    const client = await pool.connect();
    try {
      await client.query("begin");
      for (const part of file.sql.split("--> statement-breakpoint")) {
        const statement = part.trim();
        if (statement) await client.query(statement);
      }
      await client.query("insert into schema_migrations (name) values ($1)", [file.name]);
      await client.query("commit");
    } catch (error) {
      await client.query("rollback").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }
}

async function migratePostgres(pool: pg.Pool) {
  await withMigrationLock(pool, async () => {
    const files = await migrationFiles();
    const journal = await drizzleJournalPresent();
    const applied = (await drizzleMigrationCount(pool)) >= files.length;
    if (!journal || applied) {
      await applySqlFiles(pool);
      return;
    }
    await migrate(drizzle(pool), { migrationsFolder: path.join(process.cwd(), "drizzle") });
    await applySqlFiles(pool);
  });
}

async function startEmbeddedDatabase() {
  if (!process.env.DATABASE_URL?.trim()) process.env.DATABASE_URL = PLACEHOLDER_URL;
  resetEnvCache();
  const pool = await startPglite();
  setPool(pool);
  await applySqlFiles(pool);
  globalState.documentAssistantEngine = "pglite";
  logger.info({ engine: "pglite" }, "embedded postgres with pgvector ready");
  await seedDemoCorpus();
  logger.info("demo corpus seeded");
  await cleanupExpiredDemoUsersIfDue();
}

function productionPostgresRequired(configured: string) {
  return process.env.NODE_ENV === "production" && configured.length > 0;
}

async function prepare() {
  const configured = process.env.DATABASE_URL?.trim() ?? "";
  if (configured) {
    const pool = new pg.Pool(postgresPoolConfig(configured));
    try {
      setPool(pool);
      if (!(await postgresHasVector())) throw new Error("postgres vector extension is unavailable");
      await migratePostgres(pool);
      globalState.documentAssistantEngine = "postgres";
      logger.info({ engine: "postgres" }, "database ready");
      logger.info("migrations applied");
      try {
        await withTimeout(seedDemoCorpus(), 8_000);
        logger.info("demo corpus seeded");
      } catch (error) {
        logger.error(safeErrorFields(error), "demo corpus seed failed");
      }
      await cleanupExpiredDemoUsersIfDue();
      return;
    } catch (error) {
      clearPool();
      globalState.documentAssistantEngine = undefined;
      if (productionPostgresRequired(configured)) throw error;
      logger.error("postgres setup failed, switching to embedded database");
    }
  }
  await startEmbeddedDatabase();
}
