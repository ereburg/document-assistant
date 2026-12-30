import { makeScan } from "./scan";
import { test, expect } from "@playwright/test";

test("public demo rejects disabled account entry points", async ({ request }) => {
  const auth = await request.get("/api/auth/providers");
  expect(await auth.json()).toEqual({
    demo: true,
    registration: false,
    emailPassword: false,
    github: false,
    google: false,
  });
  for (const path of ["sign-up/email", "sign-in/email", "sign-in/social", "update-user"]) {
    const res = await request.post("/api/auth/" + path, {
      data: { email: "demo@example.org", password: "demo-password", name: "Guest" },
    });
    expect(res.status()).toBe(403);
    expect(await res.json()).toMatchObject({ error: { code: "auth_disabled" } });
  }
});

for (const width of [390, 1280]) {
  test("guest-only login, local OCR citation and restricted profile " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const start = Date.now();
    await page.goto("/register");
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByText(/Без регистрации/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Войти", exact: true })).toHaveCount(0);
    await expect(page.locator("form")).toHaveCount(0);
    await expect(page.getByText(/Создать аккаунт|Войти через/)).toHaveCount(0);
    await page.getByRole("button", { name: "Открыть пример" }).click();
    await page.getByRole("button", { name: /Демо · 24 ч/ }).click();
    const info = page.getByRole("dialog", { name: "Деморежим" });
    await expect(info.getByRole("button", { name: "Выйти из демо" })).toBeVisible();
    await expect(info.getByRole("button", { name: "Войти в аккаунт" })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await page.getByRole("combobox", { name: "Провайдер" }).click();
    await expect(page.getByText("Локальный поиск по документам")).toBeVisible();
    await expect(page.getByRole("option")).toHaveCount(2);
    await page.keyboard.press("Escape");
    const quote = page.locator(".quote-card").first();
    await expect(quote).toContainText("кабинете 214");
    await quote.click();
    await expect(page.locator(".ocr-layer mark").filter({ hasText: "214" }).first()).toBeInViewport();
    const elapsed = Date.now() - start;
    console.log("Guest entry to highlighted OCR citation", width, elapsed, "ms");
    expect(elapsed).toBeLessThan(60000);
    await page.goto("/profile?keys=1");
    await expect(page.getByRole("heading", { name: "Профиль", exact: true })).toBeVisible();
    await expect(page.getByText("Ключи API")).toHaveCount(0);
    for (const method of ["GET", "PUT", "DELETE"]) {
      const res = await page.request.fetch("/api/settings/providers", { method });
      expect(res.status()).toBe(403);
      expect(await res.json()).toMatchObject({ error: { code: "keys_disabled" } });
    }
    const probe = await page.request.post("/api/providers/test", { data: { provider: "openrouter" } });
    expect(probe.status()).toBe(403);
  });
}

for (const width of [390, 1280]) {
  test("guest upload runs OCR and opens the citation in the uploaded scan " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const buffer = await makeScan(page);
    const api = page.request;
    expect((await api.post("/api/auth/demo")).ok()).toBe(true);
    const upload = await api.post("/api/documents", {
      multipart: { file: { name: "guest.pdf", mimeType: "application/pdf", buffer } },
    });
    expect(upload.ok()).toBe(true);
    const { id } = await upload.json();
    await expect
      .poll(async () => (await (await api.get("/api/documents/" + id)).json()).document.status, {
        timeout: 30000,
      })
      .toBe("ready");
    await page.goto("/chat?document=" + id);
    const input = page.getByRole("textbox", { name: "Вопрос по документам" });
    await input.fill("До которого часа открыта запись?");
    const answer = page.waitForResponse("**/api/chat");
    await input.press("Enter");
    expect(await (await answer).text()).toContain(id);
    await page
      .getByRole("button", { name: /Источник \[1\]/ })
      .first()
      .click();
    await expect(page.locator(".ocr-layer mark").filter({ hasText: "20:00" }).first()).toBeInViewport();
    await page.keyboard.press("Escape");
    if (width < 1024) await page.getByRole("button", { name: "Открыть меню" }).click();
    await page.getByRole("link", { name: "Профиль" }).click();
    await expect(page.getByRole("button", { name: "Войти в аккаунт" })).toHaveCount(0);
    await page.getByRole("button", { name: "Выйти из демо", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Выйти из демо" }).click();
    await expect(page).toHaveURL(/\/login/);
    expect((await api.get("/api/documents/" + id)).status()).toBe(401);
  });
}
