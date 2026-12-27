import { z } from "zod";
import { getPool } from "../src/server/db/client";
import { getEmbeddingProvider } from "../src/server/ingest/embed";
import { inspectIndex, repairIndex } from "../src/server/ingest/repair-index";
const [id, flag, model, ...extra] = process.argv.slice(2);
if (
  !process.env.DATABASE_URL?.trim() ||
  !z.uuid().safeParse(id).success ||
  extra.length ||
  (flag !== undefined && (flag !== "--fill" || !model))
)
  throw Error("Set DATABASE_URL and run db:repair-index <document-uuid> [--fill <model>]");
try {
  console.log({ model: getEmbeddingProvider().model, ...(await inspectIndex(id)) });
  if (flag) {
    const repaired = await repairIndex(id, model);
    const state = await inspectIndex(id);
    console.log({ repaired, ...state });
    if (state.missing || state.incompatible || !state.total) process.exitCode = 1;
  }
} finally {
  await getPool().end();
}
