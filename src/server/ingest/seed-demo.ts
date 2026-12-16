import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { and, eq } from "drizzle-orm";
import { DEMO_SESSION_ID } from "@/server/db/constants";
import { getDb } from "@/server/db/client";
import { documents } from "@/server/db/schema";
import { demoFiles } from "./demo-files";
import { detectDocumentKind } from "./detect";
import { processDocument } from "./process";
import { saveUpload } from "./storage";

async function demoCorpus(): Promise<Array<{ name: string; bytes: Uint8Array }>> {
  try {
    const directory = path.join(process.cwd(), "eval/docs");
    const names = (await readdir(directory)).filter((name) => /\.(md|markdown|pdf|docx)$/i.test(name)).sort();
    if (names.length > 0) {
      return await Promise.all(
        names.map(async (name) => ({ name, bytes: new Uint8Array(await readFile(path.join(directory, name))) })),
      );
    }
  } catch {
    // The hosted bundle may not have the repository working directory.
  }
  return demoFiles.map((file) => ({ name: file.name, bytes: Uint8Array.from(Buffer.from(file.base64, "base64")) }));
}

export async function seedDemoCorpus() {
  const files = await demoCorpus();
  const db = getDb();
  for (const file of files) {
    const ready = await db
      .select({ id: documents.id })
      .from(documents)
      .where(and(eq(documents.sessionId, DEMO_SESSION_ID), eq(documents.title, file.name), eq(documents.status, "ready")));
    if (ready.length > 0) continue;

    const bytes = file.bytes;
    const detected = detectDocumentKind(bytes, file.name);
    if (!detected) continue;
    const id = crypto.randomUUID();
    await saveUpload(id, bytes);
    await db.insert(documents).values({
      id,
      sessionId: DEMO_SESSION_ID,
      title: file.name,
      mime: detected.mime,
      sizeBytes: bytes.byteLength,
      status: "queued",
    });
    await processDocument(id, "seed");
  }
}
