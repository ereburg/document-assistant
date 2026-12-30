import { expect, it } from "bun:test";
import { ensureDatabase } from "@/server/db/bootstrap";
import { DEMO_USER_ID } from "@/server/db/constants";
import { getDb } from "@/server/db/client";
import { documents } from "@/server/db/schema";
import { eq } from "drizzle-orm";
import { enqueueDocument, findUploadOperation } from "./queue";
import { readUpload, deleteUpload } from "./storage";

it("reserves one original per owner and operation even for concurrent uploads", async () => {
  await ensureDatabase();
  const operation = crypto.randomUUID();
  const ids = [crypto.randomUUID(), crypto.randomUUID()];
  const bytes = new TextEncoder().encode("Документ");
  try {
    const results = await Promise.all(
      ids.map((id) =>
        enqueueDocument(
          {
            id,
            userId: DEMO_USER_ID,
            title: "test.md",
            mime: "text/markdown",
            uploadOperationId: operation,
          },
          bytes,
        ),
      ),
    );
    const saved = await findUploadOperation(DEMO_USER_ID, operation);
    expect(saved?.status).toBe("queued");
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(results.find(Boolean)?.id).toBe(saved?.id);
    expect(await findUploadOperation("other", operation)).toBeUndefined();
    expect((await readUpload(saved!.id)).equals(bytes)).toBe(true);
    await expect(readUpload(ids.find((id) => id !== saved?.id)!)).rejects.toThrow();
  } finally {
    for (const id of ids) {
      await getDb().delete(documents).where(eq(documents.id, id));
      await deleteUpload(id);
    }
  }
}, 60_000);
