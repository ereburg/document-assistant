import { expect, it } from "bun:test";
import { createOcrCache } from "./ocr-worker";

async function start() {
  return {
    stops: 0,
    async terminate() {
      this.stops++;
    },
  };
}
it("reuses a healthy worker for the same owner up to its document limit", async () => {
  const pool = createOcrCache(start, 30000, 2);
  const first = await pool.acquire("alice");
  await first.release(true);
  const second = await pool.acquire("alice");
  expect(second.worker).toBe(first.worker);
  await second.release(true);
  expect(first.worker.stops).toBe(1);
  await pool.dispose();
});
it("never lends a busy worker or reuses one across owners", async () => {
  const pool = createOcrCache(start);
  const a = await pool.acquire("a");
  const b = await pool.acquire("a");
  expect(a.worker).not.toBe(b.worker);
  await a.release(true);
  const other = await pool.acquire("b");
  expect(other.worker).not.toBe(a.worker);
  await other.release(true);
  await b.release(true);
  expect(b.worker.stops).toBe(1);
  expect(other.worker.stops).toBe(1);
  await pool.dispose();
  expect(a.worker.stops).toBe(1);
});
it("discards failed and unscoped jobs and expires idle workers", async () => {
  const pool = createOcrCache(start, 10);
  const bad = await pool.acquire("a");
  await bad.release(false);
  expect(bad.worker.stops).toBe(1);
  const anonymous = await pool.acquire();
  await anonymous.release(true);
  expect(anonymous.worker.stops).toBe(1);
  const good = await pool.acquire("a");
  await good.release(true);
  await new Promise((resolve) => setTimeout(resolve, 45));
  expect(good.worker.stops).toBe(1);
  await pool.dispose();
});
