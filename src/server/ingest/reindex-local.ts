import "server-only";
import { getPool } from "@/server/db/client";
import { localEmbedding } from "./embed";

// The caller explicitly opts into replacing vectors across the database.
// Keep chunk ids intact so historical citations remain readable.
export async function reindexLocal() {
  const pool = getPool();
  let total = 0;
  for (;;) {
    const db = await pool.connect();
    try {
      await db.query("begin");
      const batch = await db.query<{ id: string; content: string }>(
        "select c.id,c.content from chunks c join documents d on d.id=c.document_id where d.status='ready' and (c.embedding is null or c.embedding_model is distinct from 'local-hash') order by c.id limit 32 for update of c",
      );
      for (const row of batch.rows) {
        await db.query("update chunks set embedding=$1::vector, embedding_model='local-hash' where id=$2", [
          JSON.stringify(localEmbedding(row.content)),
          row.id,
        ]);
      }
      await db.query("commit");
      total += batch.rows.length;
      if (!batch.rows.length) return total;
    } catch (error) {
      await db.query("rollback");
      throw error;
    } finally {
      db.release();
    }
  }
}
