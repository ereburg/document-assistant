import { expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { embeddedMigrations } from "./embedded-migrations";
import { inspectHistory } from "./bootstrap";
import type pg from "pg";
it("ships the exact journal in order", () => {
  const journal = JSON.parse(readFileSync("drizzle/meta/_journal.json", "utf8"));
  expect(embeddedMigrations).toEqual(
    journal.entries.map(({ tag }: { tag: string }) => ({
      name: tag + ".sql",
      sql: readFileSync("drizzle/" + tag + ".sql", "utf8"),
    })),
  );
});
it("refuses anonymous or divergent databases before any writes", async () => {
  for (const rows of [
    [{ anonymous: true }],
    [{ journal: true }, { hash: "other" }],
    [{ names: true }, { name: "0003_reliability.sql" }],
  ]) {
    const pool = {
      query: async (sql: string) => {
        expect(sql.startsWith("select")).toBe(true);
        return { rows: [rows.shift()] };
      },
    };
    await expect(inspectHistory(pool as unknown as pg.Pool)).rejects.toThrow("Incompatible");
  }
});
