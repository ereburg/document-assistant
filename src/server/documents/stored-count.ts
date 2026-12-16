import { count, eq } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { documents } from "@/server/db/schema";

export async function storedDocumentCount(sessionId: string) {
  const [row] = await getDb().select({ value: count() }).from(documents).where(eq(documents.sessionId, sessionId));
  return Number(row?.value ?? 0);
}
