import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { DEMO_USER_ID } from "@/server/db/constants";
import { rowsOf } from "@/server/db/rows";
import { demoDocuments } from "./demo-sources";

export async function demoReadiness() {
  const result = await getDb().execute(sql`
   select d.title, count(c.embedding) = d.total_chunks as indexed
   from documents d join chunks c on c.document_id = d.id and c.user_id = d.user_id
   where d.is_demo_corpus and d.user_id = ${DEMO_USER_ID} and d.status = 'ready'
   group by d.id, d.title, d.total_chunks
   having count(distinct c.idx) = d.total_chunks and count(*) = d.total_chunks
 `);
  const available = new Set<string>();
  const indexed = new Set<string>();
  for (const row of rowsOf(result)) {
    if (typeof row.title !== "string") continue;
    available.add(row.title);
    if (row.indexed === true) indexed.add(row.title);
  }
  const complete = demoDocuments.every((doc) => available.has(doc.name));
  const status = !complete
    ? "incomplete"
    : demoDocuments.every((doc) => indexed.has(doc.name))
      ? "ready"
      : "degraded";
  return { status, available };
}
