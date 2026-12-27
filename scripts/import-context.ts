import pg from "pg";
import { randomUUID } from "node:crypto";
import { join, resolve } from "node:path";
import { readFile, writeFile, rm, mkdir } from "node:fs/promises";
import { localEmbedding } from "../src/server/ingest/embed";
import { inspectHistory } from "../src/server/db/bootstrap";

const { SOURCE_DATABASE_URL, DATABASE_URL, SOURCE_UPLOADS_DIR, UPLOADS_DIR, CONTEXT_OWNER_ID } = process.env;
if (
  !SOURCE_DATABASE_URL ||
  !DATABASE_URL ||
  SOURCE_DATABASE_URL === DATABASE_URL ||
  !SOURCE_UPLOADS_DIR ||
  !UPLOADS_DIR ||
  resolve(SOURCE_UPLOADS_DIR) === resolve(UPLOADS_DIR)
)
  throw Error("Separate databases and upload directories required");
const source = new pg.Client({ connectionString: SOURCE_DATABASE_URL });
const pool = new pg.Pool({ connectionString: DATABASE_URL });
const created: string[] = [];
await source.connect();
const target = await pool.connect();
let committing = false;
try {
  await source.query("begin isolation level repeatable read read only");
  await inspectHistory(pool);
  await target.query("begin");
  if (
    CONTEXT_OWNER_ID &&
    !(await target.query('select 1 from "user" where id=$1 and not is_demo', [CONTEXT_OWNER_ID])).rowCount
  )
    throw Error("Choose a registered non-demo owner");
  const owners = new Map<string, string>([["demo", "demo"]]);
  const docs = new Map<string, string>(),
    chats = new Map<string, string>();
  await mkdir(UPLOADS_DIR, { recursive: true, mode: 0o700 });
  const tables = {
    documents:
      "id session_id title mime size_bytes status error page_count created_at processed_chunks total_chunks attempts",
    chunks: "id document_id idx content heading page token_count injection_flag",
    ocr_pages: "document_id page layer",
    chats: "id external_id session_id title created_at updated_at",
    messages: "id chat_id role parts created_at position client_id metadata cited_ranks",
    message_citations: "message_id chunk_id rank score",
    usage_logs:
      "id session_id kind provider model input_tokens output_tokens cost_rub latency_ms request_id created_at",
    leads: "id chat_id name contact summary webhook_status operation_key created_at",
  };
  for (const [table, fields] of Object.entries(tables)) {
    const { rows } = await source.query("select " + fields.split(" ").join(",") + " from " + table);
    for (const row of rows) {
      if (row.session_id !== undefined) {
        const key = row.session_id;
        if (!owners.has(key)) {
          const id = CONTEXT_OWNER_ID || randomUUID();
          if (!CONTEXT_OWNER_ID)
            await target.query('insert into "user" (id,name,email) values ($1,$2,$3)', [
              id,
              "Архив " + owners.size,
              id + "@archive.invalid",
            ]);
          owners.set(key, id);
        }
        row.user_id = owners.get(key);
        delete row.session_id;
      }
      if (table === "documents") {
        if (!["ready", "failed"].includes(row.status))
          throw Error("Wait for pending uploads before taking snapshot");
        docs.set(row.id, row.user_id);
        row.is_demo_corpus = row.user_id === "demo";
        const bytes = await readFile(join(SOURCE_UPLOADS_DIR, row.id));
        if (bytes.length !== row.size_bytes) throw Error("Upload length mismatch");
        const path = join(UPLOADS_DIR, row.id);
        await writeFile(path, bytes, { flag: "wx", mode: 0o600 });
        created.push(path);
        if (!(await readFile(path)).equals(bytes)) throw Error("File verification failed");
      }
      if (table === "chats") chats.set(row.id, row.user_id);
      if (table === "messages" || table === "leads") {
        row.user_id = chats.get(row.chat_id);
        if (!row.user_id) throw Error("Orphan record requires an explicit owner");
      }
      if (table === "chunks") {
        row.user_id = docs.get(row.document_id);
        row.embedding = JSON.stringify(localEmbedding(row.content));
        row.embedding_model = "local-hash";
      }
      const keys = Object.keys(row);
      const values = keys.map((k) =>
        ["parts", "metadata", "cited_ranks", "layer"].includes(k) && row[k] != null
          ? JSON.stringify(row[k])
          : row[k],
      );
      await target.query(
        "insert into " +
          table +
          " (" +
          keys.join(",") +
          ") values (" +
          keys.map((_, i) => "$" + (i + 1)).join(",") +
          ")",
        values,
      );
    }
    console.log(table, rows.length);
  }
  if (
    (
      await target.query(
        "select 1 from message_citations c join messages m on m.id=c.message_id join chunks k on k.id=c.chunk_id join documents d on d.id=k.document_id where m.user_id<>k.user_id and not d.is_demo_corpus limit 1",
      )
    ).rowCount
  )
    throw Error("Private citation crosses owners");
  committing = true;
  await target.query("commit");
  console.log("Imported sessions", owners.size - 1);
} catch (e) {
  await target.query("rollback").catch(() => {});
  if (!committing) for (const path of created) await rm(path, { force: true });
  throw e;
} finally {
  target.release();
  await pool.end();
  await source.end();
}
