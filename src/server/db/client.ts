import "server-only";

import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import { getEnv } from "../config/env";
import * as schema from "./schema";

type Database = NodePgDatabase<typeof schema>;

const globalForDb = globalThis as typeof globalThis & {
  documentAssistantPool?: pg.Pool;
};

export function setPool(pool: pg.Pool) {
  globalForDb.documentAssistantPool = pool;
}

export function getPool() {
  if (!globalForDb.documentAssistantPool) {
    const env = getEnv();
    globalForDb.documentAssistantPool = new pg.Pool({ connectionString: env.DATABASE_URL });
  }
  return globalForDb.documentAssistantPool;
}

export function getDb(): Database {
  return drizzle(getPool(), { schema });
}
