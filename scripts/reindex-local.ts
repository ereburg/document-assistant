import { ensureDatabase } from "../src/server/db/bootstrap";
import { getPool } from "../src/server/db/client";
import { reindexLocal } from "../src/server/ingest/reindex-local";

if (
  !process.env.DATABASE_URL?.trim() ||
  process.env.EMBEDDING_PROVIDER !== "local" ||
  !process.argv.includes("--replace-vectors")
)
  throw Error("Set DATABASE_URL, EMBEDDING_PROVIDER=local and pass --replace-vectors");
await ensureDatabase();
try {
  console.log("Reindexed chunks:", await reindexLocal());
} finally {
  await getPool().end();
}
