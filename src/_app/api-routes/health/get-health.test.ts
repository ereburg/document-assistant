import { sql } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { seedDemoCorpus } from "@/server/ingest/seed-demo";
import { POST as demoLogin } from "../auth/demo-login";
import { GET as ready } from "./get-ready";
import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { GET } from "./get-health";
import { ensureDatabase } from "@/server/db/bootstrap";
import { resetEnvCache } from "@/server/config/env";

const env = process.env as Record<string, string | undefined>;

describe("health engine", () => {
  beforeAll(async () => {
    delete env.DATABASE_URL;
    env.DA_PGLITE_DIR = "memory://";
    env.EMBEDDING_PROVIDER = "local";
    env.BETTER_AUTH_SECRET = "buntest-better-auth-secret-32chars";
    resetEnvCache();
    await ensureDatabase();
  }, 60_000);

  afterAll(() => {
    env.NODE_ENV = "test";
    delete env.DATABASE_URL;
    resetEnvCache();
  });

  it("reports the active engine", async () => {
    const response = await GET(new Request("http://local/api/health"));
    const body = (await response.json()) as { ok: boolean; engine: string };
    expect(response.status).toBe(200);
    expect(body.ok).toBe(true);
    expect(body.engine).toBe("pglite");
  });

  it("restores the OCR layer if a demo scan loses its word coordinates", async () => {
    const request = new Request("http://local/api/ready");
    await getDb().execute(
      sql`delete from ocr_pages where page=2 and document_id in (select id from documents where is_demo_corpus)`,
    );
    expect((await ready(request)).status).toBe(503);
    await seedDemoCorpus();
    expect((await ready(request)).status).toBe(200);
  });

  it("accepts the internal embedded URL in a production build", async () => {
    const previous = env.NODE_ENV;
    try {
      env.NODE_ENV = "production";
      expect((await GET(new Request("http://local/api/health"))).status).toBe(200);
    } finally {
      env.NODE_ENV = previous;
    }
  });

  it("distinguishes a partial index from missing documents and recovers after seed", async () => {
    const request = new Request("http://local/api/ready");
    const db = getDb();
    expect((await ready(request)).status).toBe(200);
    await db.execute(
      sql`update chunks set embedding=null where id=(select c.id from chunks c join documents d on c.document_id=d.id where d.is_demo_corpus limit 1)`,
    );
    const degraded = await ready(request);
    expect(degraded.status).toBe(503);
    expect(await degraded.json()).toMatchObject({ ok: false, demo: "degraded" });
    const ids = async () => (await db.execute(sql`select id from chunks order by id`)).rows;
    const before = await ids();
    await Promise.all([seedDemoCorpus(), seedDemoCorpus()]);
    expect((await ready(request)).status).toBe(200);
    await seedDemoCorpus();
    expect(await ids()).toEqual(before);
    await db.execute(
      sql`update chunks set embedding_model='obsolete' where document_id in (select id from documents where is_demo_corpus)`,
    );
    expect((await ready(request)).status).toBe(503);
    await seedDemoCorpus();
    expect((await ready(request)).status).toBe(200);
    expect(await ids()).toEqual(before);
    await db.execute(
      sql`delete from chunks where document_id in (
        select c.document_id from chunks c join documents d on d.id=c.document_id
        where d.is_demo_corpus limit 1
      )`,
    );
    const incomplete = await ready(request);
    expect(incomplete.status).toBe(503);
    expect(await incomplete.json()).toMatchObject({ ok: false, demo: "incomplete" });
    expect((await GET(request)).status).toBe(200);
    expect((await demoLogin(new Request("http://local/api/auth/demo", { method: "POST" }))).status).toBe(503);
    await seedDemoCorpus();
    expect(await (await ready(request)).json()).toMatchObject({ ok: true, demo: "ready" });
  });

  it("returns 503 when production has DATABASE_URL but the engine is not postgres", async () => {
    env.NODE_ENV = "production";
    env.DATABASE_URL = "postgres://reviewer@127.0.0.1:1/document_assistant";
    const response = await GET(new Request("http://local/api/health"));
    const body = (await response.json()) as { ok: boolean; engine: string };
    expect(response.status).toBe(503);
    expect(body.ok).toBe(false);
    expect(body.engine).toBe("pglite");
  });
});
