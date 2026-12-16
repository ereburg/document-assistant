import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { and, eq } from "drizzle-orm";
import { DEMO_SESSION_ID } from "@/server/db/constants";
import { getDb } from "@/server/db/client";
import { documents } from "@/server/db/schema";
import { detectDocumentKind } from "./detect";
import { processDocument } from "./process";
import { saveUpload } from "./storage";

export async function seedDemoCorpus() {
  const directory = path.join(process.cwd(), "eval/docs");
  const names = (await readdir(directory)).filter((name) => /\.(md|markdown|pdf|docx)$/i.test(name)).sort();
  const db = getDb();
  for (const name of names) {
    const ready = await db
      .select({ id: documents.id })
      .from(documents)
      .where(and(eq(documents.sessionId, DEMO_SESSION_ID), eq(documents.title, name), eq(documents.status, "ready")));
    if (ready.length > 0) continue;

    const bytes = new Uint8Array(await readFile(path.join(directory, name)));
    const detected = detectDocumentKind(bytes, name);
    if (!detected) continue;
    const id = crypto.randomUUID();
    await saveUpload(id, bytes);
    await db.insert(documents).values({
      id,
      sessionId: DEMO_SESSION_ID,
      title: name,
      mime: detected.mime,
      sizeBytes: bytes.byteLength,
      status: "queued",
    });
    await processDocument(id, "seed");
  }
}
