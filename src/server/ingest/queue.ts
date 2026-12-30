import "server-only";
import { and, asc, eq, inArray, lte, sql } from "drizzle-orm";
import { getEnv } from "@/server/config/env";
import { getDb } from "@/server/db/client";
import { sessionDocumentRoom } from "@/server/documents/limits";
import { storedDocumentCount } from "@/server/documents/stored-count";
import { user, chunks, documents, ocrPages } from "@/server/db/schema";
import { DEMO_USER_ID } from "@/server/db/constants";
import { deleteUpload, saveUpload } from "./storage";

const due = () =>
  and(
    inArray(documents.status, ["uploading", "queued", "parsing", "embedding", "deleting"]),
    lte(documents.availableAt, sql`now()`),
  );
export const lease = sql`now() + interval '3 minutes'`;

type Upload = Pick<typeof documents.$inferInsert, "title" | "mime" | "userId" | "uploadOperationId"> & {
  id: string;
};

export async function findUploadOperation(
  userId: string,
  operation: string,
  db: Pick<ReturnType<typeof getDb>, "select"> = getDb(),
) {
  const [row] = await db
    .select({
      id: documents.id,
      title: documents.title,
      size: documents.sizeBytes,
      status: documents.status,
    })
    .from(documents)
    .where(
      and(
        eq(documents.userId, userId),
        eq(documents.uploadOperationId, operation),
        eq(documents.isDemoCorpus, false),
      ),
    );
  return row;
}

export class StorageLimitError extends Error {}
export class DocumentLimitError extends Error {}

export async function enqueueDocument(row: Upload, bytes: Uint8Array) {
  // Reserve the ID before writing. A crash leaves a recoverable cleanup job.
  const db = getDb();
  const previous = await db.transaction(async (tx) => {
    // Serialize the last free slot per owner. File I/O stays outside the lock.
    await tx.select({ id: user.id }).from(user).where(eq(user.id, row.userId)).for("update");
    // Another request may have reserved this operation while our body was in flight.
    if (row.uploadOperationId) {
      const saved = await findUploadOperation(row.userId, row.uploadOperationId, tx);
      if (saved) return saved;
    }
    const room = sessionDocumentRoom(await storedDocumentCount(row.userId, tx));
    if (!room.ok) throw new DocumentLimitError(room.message);
    // All owners reserve from one budget. Separate statements ensure the sum
    // sees the previous writer's commit under PostgreSQL READ COMMITTED.
    await tx.execute(sql`select pg_advisory_xact_lock(781624103)`);
    const [usage] = await tx
      .select({ bytes: sql<string>`coalesce(sum(${documents.sizeBytes}),0)` })
      .from(documents)
      .where(eq(documents.isDemoCorpus, false));
    if (Number(usage.bytes) > getEnv().STORAGE_BUDGET_BYTES - bytes.byteLength)
      throw new StorageLimitError("Хранилище заполнено. Удалите ненужные документы или попробуйте позже.");
    await tx.insert(documents).values({
      ...row,
      sizeBytes: bytes.length,
      status: "uploading",
      availableAt: lease,
    });
  });
  if (previous) return previous;
  const pending = and(eq(documents.id, row.id), eq(documents.status, "uploading"));
  try {
    await saveUpload(row.id, bytes);
  } catch (error) {
    await db
      .update(documents)
      .set({ status: "deleting", availableAt: sql`now()` })
      .where(pending);
    throw error;
  }
  const queued = await db
    .update(documents)
    .set({ status: "queued", availableAt: sql`now()` })
    .where(pending);
  if (!queued.rowCount) {
    await deleteUpload(row.id);
    throw new Error("Upload expired");
  }
}

export async function claimDocument(id?: string) {
  return getDb().transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(documents)
      .where(and(due(), id ? eq(documents.id, id) : undefined))
      .orderBy(asc(documents.availableAt))
      .limit(1)
      .for("update", { skipLocked: true });
    if (!row) return;
    const deleting = row.status === "deleting" || row.status === "uploading";
    const exhausted = !deleting && row.attempts >= 3;
    await tx.delete(ocrPages).where(eq(ocrPages.documentId, row.id));
    await tx.delete(chunks).where(eq(chunks.documentId, row.id));
    const claimId = crypto.randomUUID();
    await tx
      .update(documents)
      .set({
        processedChunks: 0,
        totalChunks: null,
        claimId: exhausted ? null : claimId,
        attempts: row.attempts + (exhausted || deleting ? 0 : 1),
        status: exhausted ? "failed" : deleting ? "deleting" : "parsing",
        error: exhausted ? "Обработка прервана несколько раз. Повторите попытку." : null,
        availableAt: lease,
      })
      .where(eq(documents.id, row.id));
    if (!exhausted) return { ...row, deleting, claimId, attempts: row.attempts + 1 };
  });
}

export async function finishDeletion(id: string) {
  await deleteUpload(id);
  await getDb()
    .delete(documents)
    .where(and(eq(documents.id, id), eq(documents.status, "deleting")));
}

export async function deleteDocument(id: string, userId: string) {
  if (userId === DEMO_USER_ID) return false;
  const [removed] = await getDb()
    .update(documents)
    .set({ status: "deleting", claimId: null, availableAt: sql`now()` })
    .where(and(eq(documents.id, id), eq(documents.userId, userId), eq(documents.isDemoCorpus, false)))
    .returning({ id: documents.id });
  if (!removed) return false;
  await finishDeletion(id);
  return true;
}

export async function retryDocument(id: string, userId: string) {
  if (userId === DEMO_USER_ID) return false;
  const result = await getDb()
    .update(documents)
    .set({
      status: "queued",
      attempts: 0,
      claimId: null,
      error: null,
      availableAt: sql`now()`,
      processedChunks: 0,
      totalChunks: null,
      pageCount: null,
    })
    .where(
      and(
        eq(documents.id, id),
        eq(documents.userId, userId),
        eq(documents.isDemoCorpus, false),
        eq(documents.status, "failed"),
      ),
    );
  return result.rowCount === 1;
}
