import { expect, test, type APIResponse, type BrowserContext } from "@playwright/test";
import { makeScan } from "./scan";

test("two owners keep PDF, OCR, settings, usage and chat private across sign-out", async ({
  page,
  browser,
  baseURL,
}) => {
  const headers = { origin: baseURL! };
  const alice = page.context();
  const bob = await browser.newContext({ baseURL });
  const key = "fixture-private-" + crypto.randomUUID();
  const credentials = { email: crypto.randomUUID() + "@example.org", password: crypto.randomUUID() };
  const external = new Set<string>();
  const check = (body: string) => {
    expect(body).not.toContain(key);
    expect(body).not.toMatch(
      /encrypted_?api_?key|sk-or-|http-referer|openrouter\.ai|api\.openai\.com|https?:\/\/(?:localhost|127\.0\.0\.1):(?:8000|39117|11434)/i,
    );
  };
  const read = async (response: APIResponse) => {
    expect(response.ok(), response.url()).toBe(true);
    check(await response.text());
    return response.json();
  };
  async function register(context: BrowserContext, email: string) {
    const result = await context.request.post("/api/auth/sign-up/email", {
      data: { ...credentials, email, name: "Test" },
    });
    expect(result.ok()).toBe(true);
  }
  try {
    await register(alice, credentials.email);
    await register(bob, crypto.randomUUID() + "@example.org");
    const owner = alice.request;
    const other = bob.request;
    const settings = "/api/settings/providers";
    const saved = await read(await owner.put(settings, { data: { providerId: "openai", apiKey: key } }));
    expect(saved.isConfigured).toBe(true);
    expect((await read(await other.get(settings))).providers).not.toContainEqual(
      expect.objectContaining({ isConfigured: true }),
    );
    expect((await read(await owner.post("/api/providers/test", { data: { provider: "demo" } }))).ok).toBe(
      true,
    );
    const buffer = await makeScan(page);
    const { id } = await read(
      await owner.post("/api/documents", {
        multipart: { file: { name: "private.pdf", mimeType: "application/pdf", buffer } },
      }),
    );
    const doc = "/api/documents/" + id;
    await expect
      .poll(async () => (await read(await owner.get(doc))).document.status, { timeout: 30000 })
      .toBe("ready");
    expect((await owner.get(doc + "/original")).status()).toBe(200);
    expect((await read(await owner.get(doc + "/ocr?page=2"))).words.length).toBeGreaterThan(0);
    for (const path of [doc, doc + "/original", doc + "/ocr?page=2"])
      expect((await other.get(path)).status()).toBe(404);
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (/^https?:$/.test(url.protocol) && url.origin !== baseURL) external.add(url.origin);
    });
    await page.addInitScript(() => localStorage.setItem("da-llm-provider", "demo"));
    await page.goto("/chat?document=" + id);
    const input = page.getByRole("textbox", { name: "Вопрос по документам" });
    await input.fill("До которого часа открыта запись?");
    const answer = page.waitForResponse("**/api/chat");
    await input.press("Enter");
    const response = await answer;
    expect(response.status()).toBe(200);
    const sse = await response.text();
    check(sse);
    expect(sse).toContain("data-citations");
    expect(sse).toContain(id);
    const citation = page.getByRole("button", { name: /Источник \[1\]/ }).first();
    await citation.click();
    await expect(page.locator(".ocr-layer mark").filter({ hasText: "20:00" }).first()).toBeInViewport();
    await page.keyboard.press("Escape");
    const chat = "/api/chats/" + response.request().postDataJSON().id;
    await expect.poll(async () => (await owner.get(chat)).status()).toBe(200);
    check(await (await owner.get(chat)).text());
    expect((await other.get(chat)).status()).toBe(404);
    await expect
      .poll(async () => (await read(await owner.get("/api/usage"))).periodRequests)
      .toBeGreaterThan(0);
    expect((await read(await other.get("/api/usage"))).periodRequests).toBe(0);
    expect((await owner.post("/api/auth/sign-out", { headers, data: {} })).ok()).toBe(true);
    expect((await owner.get(chat)).status()).toBe(401);
    expect((await owner.post("/api/auth/sign-in/email", { headers, data: credentials })).ok()).toBe(true);
    expect((await owner.get(chat)).status()).toBe(200);
    expect((await read(await owner.get(settings))).providers).toContainEqual(
      expect.objectContaining({ isConfigured: true }),
    );
    expect([...external]).toEqual([]);
  } finally {
    await bob.close();
  }
});

test("a cancelled OAuth login returns to a usable login form", async ({ page }) => {
  await page.route("**/api/auth/providers", (r) =>
    r.fulfill({ json: { github: true, google: true, demo: true, emailPassword: true } }),
  );
  await page.route("**/api/auth/sign-in/social", (r) => r.fulfill({ json: { redirect: false } }));
  for (const name of ["GitHub", "Google"]) {
    await page.goto("/login");
    await page.getByRole("button", { name: "Войти", exact: true }).click();
    const started = page.waitForRequest("**/api/auth/sign-in/social");
    await page.getByRole("button", { name: "Войти через " + name }).click();
    const payload = (await started).postDataJSON();
    expect(payload.provider).toBe(name.toLowerCase());
    expect(payload.errorCallbackURL).toBe(new URL("/login", page.url()).href);
    await page.goto("/login?error=access_denied");
    await expect(page.getByText(/Вход отменён/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Войти через " + name })).toBeEnabled();
  }
});
