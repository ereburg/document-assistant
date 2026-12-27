import { test, expect } from "@playwright/test";

test("production login, answer, scan, focus return and persisted history", async ({ page, browserName }) => {
  const ready = await page.request.get("/api/ready", { headers: { "x-request-id": "private-canary" } });
  expect(ready.headers()["x-request-id"]).toMatch(/^[a-f0-9-]{36}$/);
  expect(await ready.json()).toMatchObject({ ok: true, demo: "ready", engine: "pglite" });
  expect((await page.request.get("/api/documents")).status()).toBe(401);
  if (browserName === "webkit") await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/login");
  await page.getByRole("button", { name: "Попробовать демо" }).click();
  await page.getByRole("button", { name: "Без тура" }).click();
  await page.getByRole("combobox", { name: "Провайдер" }).click();
  await page.getByRole("option", { name: "Демо", exact: true }).click();
  await page.getByRole("button", { name: /Где получить/ }).click();
  const quote = page.locator(".quote-card").first();
  await expect(quote).toContainText("кабинете 214");
  await quote.press("Enter");
  await expect(page.locator(".ocr-layer mark").filter({ hasText: "214" }).first()).toBeInViewport();
  await page.keyboard.press("Escape");
  await expect(quote).toBeFocused();
  await page.reload();
  await expect(quote).toContainText("кабинете 214");
});
