import { test, expect } from "bun:test";
import { bounded, checkSize, maxBytes, pageQueue, rasterScale } from "./processing";
test("последовательно обрабатывает страницы и останавливается по отмене", async () => {
  const controller = new AbortController();
  const seen: number[] = [];
  const run = pageQueue(4, controller.signal, async (n) => {
    seen.push(n);
    if (n === 2) {
      controller.abort();
      await new Promise(() => {});
    }
    return n;
  });
  await expect(run).rejects.toMatchObject({ name: "AbortError" });
  expect(seen).toEqual([1, 2]);
  expect(await pageQueue(2, new AbortController().signal, async (n) => n)).toEqual([1, 2]);
});
test("не ждёт зависшую страницу или открытие файла и не запускает следующие", async () => {
  const signal = new AbortController().signal;
  let calls = 0;
  await expect(
    pageQueue(
      5,
      signal,
      async () => {
        calls++;
        return new Promise(() => {});
      },
      5,
    ),
  ).rejects.toThrow("Страница 1");
  expect(calls).toBe(1);
  await expect(bounded(new Promise(() => {}), signal, 5, "Открытие")).rejects.toThrow("Открытие");
});
test("границы размера файла, страницы и растрового буфера", async () => {
  checkSize(maxBytes);
  expect(() => checkSize(maxBytes + 1)).toThrow("15 МБ");
  expect(() => checkSize(0)).toThrow("пуст");
  expect(() => rasterScale(0, 200)).toThrow();
  expect(rasterScale(20000, 10000)).toBe(0.105);
  expect(rasterScale(50, 100)).toBe(4);
  const signal = new AbortController().signal;
  expect(await pageQueue(10, signal, async (n) => n)).toHaveLength(10);
  await expect(pageQueue(11, signal, async (n) => n)).rejects.toThrow("10 страниц");
});
