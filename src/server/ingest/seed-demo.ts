import "server-only";

import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

import { and, eq, isNotNull, sql } from "drizzle-orm";
import { ensureDemoUser } from "@/server/auth/demo-user";
import { getDb } from "@/server/db/client";
import { chunks, documents } from "@/server/db/schema";
import { demoDocuments, type DemoDocument } from "./demo-sources";
import { detectDocumentKind } from "./detect";
import { processDocument } from "./process";
import { saveUpload } from "./storage";
import { textDocx, textPdf } from "./text-document";

function bytesFor(document: DemoDocument) {
  if (document.kind === "pdf") return textPdf(document.text);
  if (document.kind === "docx") return textDocx(document.text);
  return new TextEncoder().encode(document.text);
}

async function markdownFromDisk() {
  const found = new Map<string, Uint8Array>();
  try {
    const directory = path.join(process.cwd(), "eval/docs");
    const names = (await readdir(directory)).filter((name) => /\.(md|markdown)$/i.test(name));
    await Promise.all(
      names.map(async (name) => {
        found.set(name, new Uint8Array(await readFile(path.join(directory, name))));
      }),
    );
  } catch {
    // The hosted bundle may not have the repository working directory.
  }
  return found;
}

async function demoCorpus(): Promise<Array<{ name: string; bytes: Uint8Array }>> {
  const markdown = await markdownFromDisk();
  return demoDocuments.map((document) => ({
    name: document.name,
    bytes: document.kind === "md" ? (markdown.get(document.name) ?? bytesFor(document)) : bytesFor(document),
  }));
}

export async function seedDemoCorpus() {
  const db = getDb();
  const ready = await db.execute(
    sql`select count(*)::int as count from documents where is_demo_corpus = true and status = 'ready'`,
  );
  const readyCount = Number((ready.rows?.[0] as { count?: number } | undefined)?.count ?? 0);
  if (readyCount >= demoDocuments.length) return;

  const demoUser = await ensureDemoUser();
  const files = await demoCorpus();
  for (const file of files) {
    const [existing] = await db
      .select({ id: documents.id, status: documents.status })
      .from(documents)
      .where(
        and(
          eq(documents.userId, demoUser.id),
          eq(documents.isDemoCorpus, true),
          eq(documents.title, file.name),
        ),
      )
      .limit(1);
    if (existing?.status === "ready") {
      const [embedded] = await db
        .select({ id: chunks.id })
        .from(chunks)
        .where(and(eq(chunks.documentId, existing.id), isNotNull(chunks.embedding)))
        .limit(1);
      if (embedded) continue;
    }

    const bytes = file.bytes;
    const detected = detectDocumentKind(bytes, file.name);
    if (!detected) continue;
    const id = existing?.id ?? crypto.randomUUID();
    await saveUpload(id, bytes);
    if (existing) {
      await db.delete(chunks).where(eq(chunks.documentId, id));
      await db
        .update(documents)
        .set({ status: "queued", error: null, mime: detected.mime, sizeBytes: bytes.byteLength })
        .where(eq(documents.id, id));
    } else {
      await db.insert(documents).values({
        id,
        userId: demoUser.id,
        isDemoCorpus: true,
        title: file.name,
        mime: detected.mime,
        sizeBytes: bytes.byteLength,
        status: "queued",
      });
    }
    await processDocument(id, "seed");
  }
}
