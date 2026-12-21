import "server-only";

import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import { getEnv } from "../config/env";
import * as schema from "./schema";

type Database = NodePgDatabase<typeof schema>;

const globalForDb = globalThis as typeof globalThis & {
  documentAssistantPool?: pg.Pool;
};

export function postgresPoolConfig(connectionString: string): pg.PoolConfig {
  return {
    connectionString,
    max: 5,
    connectionTimeoutMillis: 8_000,
    idleTimeoutMillis: 20_000,
  };
}

export function setPool(pool: pg.Pool) {
  globalForDb.documentAssistantPool = pool;
}

export function clearPool() {
  const pool = globalForDb.documentAssistantPool;
  globalForDb.documentAssistantPool = undefined;
  void pool?.end().catch(() => undefined);
}

export function getPool() {
  if (!globalForDb.documentAssistantPool) {
    const env = getEnv();
    globalForDb.documentAssistantPool = new pg.Pool(postgresPoolConfig(env.DATABASE_URL));
  }
  return globalForDb.documentAssistantPool;
}

export function getDb(): Database {
  return drizzle(getPool(), { schema });
}
