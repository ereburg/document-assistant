import { sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { rowsOf } from "@/lib/db/rows";
import { logger } from "@/lib/logger";
import { withRequest } from "@/lib/request-context";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return withRequest(request, async () => {
    try {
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
      logger.error({ err: error }, "health check failed");
      return Response.json(
        { ok: false, database: "down", vector: false },
        { status: 503 },
      );
    }
  });
}
