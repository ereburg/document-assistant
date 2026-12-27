import { afterAll, beforeAll, expect, it } from "bun:test";
import { ensureDatabase, resetDatabaseBootstrapForTests } from "@/server/db/bootstrap";
import { DEMO_USER_ID } from "@/server/db/constants";
import { questionQuota, reserveQuestion } from "./question-quota";

beforeAll(async () => {
  await ensureDatabase();
}, 30000);
afterAll(resetDatabaseBootstrapForTests);
it("limits parallel tabs, refunds once and safely reclaims abandoned slots", async () => {
  const id = DEMO_USER_ID;
  const now = new Date("2026-12-26T23:50:00Z");
  const holds = await Promise.all(Array.from({ length: 11 }, () => reserveQuestion(id, now)));
  const active = holds.filter((h) => h !== null);
  expect(active).toHaveLength(5);
  expect(await questionQuota(id, now)).toMatchObject({ pending: 5, remaining: 0, used: 0 });
  await active[0]!(false, now);
  const replacement = await reserveQuestion(id, now);
  await active[0]!(false, now);
  await replacement!(true, now);
  await replacement!(false, now);
  expect(await questionQuota(id, now)).toMatchObject({ pending: 4, remaining: 0, used: 1 });
  const later = new Date("2026-12-26T23:56:00Z");
  expect((await questionQuota(id, later)).remaining).toBe(4);
  const next = await reserveQuestion(id, later);
  await Promise.all(active.map((h) => h(true, later)));
  await next!(true, later);
  expect((await questionQuota(id, later)).used).toBe(2);
  expect(await questionQuota(id, new Date("2026-12-27T00:00:00Z"))).toMatchObject({
    used: 0,
    remaining: 5,
    resetsAt: "2026-12-28T00:00:00.000Z",
  });
});
