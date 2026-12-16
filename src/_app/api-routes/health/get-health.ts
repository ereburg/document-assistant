import { sql } from "drizzle-orm";
import { ensureDatabase } from "@/server/db/bootstrap";
import { getDb } from "@/server/db/client";
import { rowsOf } from "@/server/db/rows";
import { logger } from "@/server/observability/logger";
import { safeErrorFields } from "@/server/observability/safe-error";
import { withRequest } from "@/server/observability/request-context";

export async function GET(request: Request) {
  return withRequest(request, async () => {
    try {
      await ensureDatabase();
      const db = getDb();
      await db.execute(sql`select 1`);
      const extension = await db.execute(sql`select extname from pg_extension where extname = 'vector'`);
      const vector = rowsOf(extension).length > 0;
      if (!vector) {
        logger.warn("postgres is up but the vector extension is missing");
        return Response.json({ ok: false, database: "up", vector: false }, { status: 503 });
      }
      return Response.json({ ok: true, database: "up", vector: true });
    } catch (error) {
      logger.error(safeErrorFields(error), "health check failed");
      return Response.json({ ok: false, database: "down", vector: false }, { status: 503 });
    }
  });
}
