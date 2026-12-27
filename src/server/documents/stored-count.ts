import "server-only";

import { and, count, eq } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { documents } from "@/server/db/schema";

export async function storedDocumentCount(
  userId: string,
  db: Pick<ReturnType<typeof getDb>, "select"> = getDb(),
) {
  const [row] = await db
    .select({ value: count() })
    .from(documents)
    .where(and(eq(documents.userId, userId), eq(documents.isDemoCorpus, false)));
  return Number(row?.value ?? 0);
}
