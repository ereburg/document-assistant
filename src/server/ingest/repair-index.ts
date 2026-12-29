import "server-only";
import { getPool } from "@/server/db/client";
import { getEmbeddingProvider } from "./embed";
import { embedBatch } from "./embed-batch";

export async function inspectIndex(documentId: string) {
  const { rows } = await getPool().query<{ total: number; missing: number; incompatible: number }>(
    `
 select count(*)::int as total,count(*) filter(where c.embedding is null)::int as missing,
 count(*) filter(where c.embedding is not null and c.embedding_model is distinct from $2)::int as incompatible
 from chunks c join documents d on d.id=c.document_id and d.user_id=c.user_id
 where d.status='ready' and d.id=$1`,
    [documentId, getEmbeddingProvider().model],
  );
  return rows[0];
}

// Maintenance is scoped to one explicitly chosen document. Do not mix
// incompatible spaces or keep a transaction open during external inference.
export async function repairIndex(documentId: string, expectedModel: string, allowDemoUpgrade = false) {
  const provider = getEmbeddingProvider();
  if (provider.model !== expectedModel) throw Error("Configured embedding model changed");
  const state = await inspectIndex(documentId);
  if (!state.total || (state.incompatible && !allowDemoUpgrade))
    throw Error("Expected a ready document with a compatible index");
  let repaired = 0;
  while (repaired < state.missing + state.incompatible) {
    const pool = getPool();
    const { rows } = await pool.query<{ id: string; content: string; user_id: string }>(
      `
 select c.id,c.content,c.user_id from chunks c join documents d on d.id=c.document_id and d.user_id=c.user_id
 where d.id=$1 and d.status='ready' and (c.embedding is null or
     ($2 and d.is_demo_corpus and c.embedding_model is distinct from $3)) order by c.idx limit 16`,
      [documentId, allowDemoUpgrade, expectedModel],
    );
    if (!rows.length) break;
    const result = await embedBatch(
      provider,
      rows.map((r) => r.content),
      rows[0].user_id,
      crypto.randomUUID(),
    );
    if (result.degraded || result.embeddings.length !== rows.length || result.embeddings.some((v) => !v))
      throw Error("Embedding service unavailable. Retry later.");
    const update = await pool.query(
      `
 update chunks c set embedding=r.embedding::vector,embedding_model=$3
 from documents d,jsonb_to_recordset($4::jsonb) as r(id uuid,content text,embedding text)
 where d.id=$1 and d.user_id=$2 and d.status='ready' and c.document_id=d.id and c.user_id=d.user_id
 and c.id=r.id and c.content=r.content and (c.embedding is null or
     ($5 and d.is_demo_corpus and c.embedding_model is distinct from $3))`,
      [
        documentId,
        rows[0].user_id,
        expectedModel,
        JSON.stringify(
          rows.map((row, i) => ({
            id: row.id,
            content: row.content,
            embedding: JSON.stringify(result.embeddings[i]),
          })),
        ),
        allowDemoUpgrade,
      ],
    );
    repaired += update.rowCount ?? 0;
    if (!update.rowCount) break;
  }
  return repaired;
}
