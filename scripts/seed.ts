import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { and, eq, inArray } from "drizzle-orm";
import { DEMO_SESSION_ID } from "../src/lib/db/constants";
import { getDb, getPool } from "../src/lib/db/client";
import { documents } from "../src/lib/db/schema";
import { detectDocumentKind } from "../src/lib/ingest/detect";
import { processDocument } from "../src/lib/ingest/process";
import { enqueueDocument } from "../src/lib/ingest/queue";

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is required");
  process.exit(1);
}

const directory = path.join(process.cwd(), "eval/docs");
const names = (await readdir(directory)).filter((name) => /\.(md|markdown|pdf|docx)$/i.test(name)).sort();
const db = getDb();

for (const name of names) {
  const ready = await db
    .select({ id: documents.id })
    .from(documents)
    .where(
      and(
        eq(documents.sessionId, DEMO_SESSION_ID),
        eq(documents.title, name),
        inArray(documents.status, ["ready", "queued", "parsing", "embedding", "uploading"]),
      ),
    );
  if (ready.length > 0) {
    console.log(`${name}: already indexed or pending`);
    continue;
  }

  const bytes = new Uint8Array(await readFile(path.join(directory, name)));
  const detected = detectDocumentKind(bytes, name);
  if (!detected) {
    console.error(`${name}: not a PDF, DOCX, or Markdown file`);
    continue;
  }

  const id = crypto.randomUUID();
  await enqueueDocument({ id, sessionId: DEMO_SESSION_ID, title: name, mime: detected.mime }, bytes);
  await processDocument(id, "seed");
  const [row] = await db
    .select({ status: documents.status, error: documents.error })
    .from(documents)
    .where(eq(documents.id, id));
  console.log(`${name}: ${row?.status ?? "missing"}${row?.error ? ` (${row.error})` : ""}`);
}

await getPool().end();
