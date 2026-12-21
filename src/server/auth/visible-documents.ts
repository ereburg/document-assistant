import "server-only";

import { eq, or } from "drizzle-orm";
import { documents } from "@/server/db/schema";

export function visibleDocumentsFilter(userId: string) {
  return or(eq(documents.userId, userId), eq(documents.isDemoCorpus, true));
}
