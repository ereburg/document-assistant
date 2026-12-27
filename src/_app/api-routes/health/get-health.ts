import { demoReadiness } from "@/server/ingest/demo-readiness";
import { sql } from "drizzle-orm";
import { databaseEngine, ensureDatabase, hasExternalDatabase } from "@/server/db/bootstrap";
import { getDb } from "@/server/db/client";
import { rowsOf } from "@/server/db/rows";
import { logger } from "@/server/observability/logger";
import { safeErrorFields } from "@/server/observability/safe-error";
import { withRequest } from "@/server/observability/request-context";

export async function GET(request: Request) {
  return checkHealth(request, false);
}

export async function checkHealth(request: Request, checkDemo: boolean) {
  return withRequest(request, async () => {
    try {
      await ensureDatabase();
      const db = getDb();
      await db.execute(sql`select 1`);
      const extension = await db.execute(sql`select extname from pg_extension where extname = 'vector'`);
      const vector = rowsOf(extension).length > 0;
      const engine = databaseEngine() ?? "unknown";
      if (!vector) {
        logger.warn("postgres is up but the vector extension is missing");
        return Response.json({ ok: false, database: "up", vector: false, engine }, { status: 503 });
      }
      if (process.env.NODE_ENV === "production" && hasExternalDatabase() && engine !== "postgres") {
        logger.error({ engine }, "production database is not postgres");
        return Response.json({ ok: false, database: "up", vector: true, engine }, { status: 503 });
      }
      const health = { database: "up", vector: true, engine };
      if (!checkDemo) return Response.json({ ok: true, ...health });
      const { status: demo } = await demoReadiness();
      const ok = demo === "ready";
      return Response.json({ ok, ...health, demo }, { status: ok ? 200 : 503 });
    } catch (error) {
      logger.error(safeErrorFields(error), "health check failed");
      return Response.json(
        { ok: false, database: "down", vector: false, engine: databaseEngine() ?? "unknown" },
        { status: 503 },
      );
    }
  });
}
