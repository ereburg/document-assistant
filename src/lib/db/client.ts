import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import { getEnv } from "../env";
import * as schema from "./schema";

type Database = NodePgDatabase<typeof schema>;

const globalForDb = globalThis as typeof globalThis & {
  documentAssistantPool?: pg.Pool;
};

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
