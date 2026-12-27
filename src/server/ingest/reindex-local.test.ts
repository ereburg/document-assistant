import { expect, it } from "bun:test";
import { ensureDatabase } from "@/server/db/bootstrap";
import { getPool } from "@/server/db/client";
import { reindexLocal } from "./reindex-local";

it("repairs missing and mismatched vectors once without replacing chunk ids", async () => {
  process.env.EMBEDDING_PROVIDER = "local";
  await ensureDatabase();
  const db = getPool();
  const { rows } = await db.query("select id from chunks order by id limit 2");
  expect(rows).toHaveLength(2);
  await db.query("update chunks set embedding=null where id=$1", [rows[0].id]);
  await db.query("update chunks set embedding_model='older' where id=$1", [rows[1].id]);
  expect(await reindexLocal()).toBe(2);
  expect(await reindexLocal()).toBe(0);
  expect(
    (
      await db.query(
        "select id from chunks where vector_dims(embedding)=1024 and embedding_model='local-hash' order by id limit 2",
      )
    ).rows,
  ).toEqual(rows);
}, 30000);
