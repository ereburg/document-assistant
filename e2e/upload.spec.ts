import { expect, test } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { textPdf } from "../src/server/ingest/text-document";
import { loginAsDemo } from "./login";

const fixtures = path.resolve(import.meta.dirname, "../test-results/upload-fixtures");

test.beforeAll(async () => {
  await mkdir(fixtures, { recursive: true });
  await writeFile(path.join(fixtures, "small.pdf"), textPdf("Код прайса СЕВ-41 для маленького файла."));
  await writeFile(path.join(fixtures, "medium-3mb.pdf"), sizedPdf(3 * 1024 * 1024 + 64_000));
  await writeFile(path.join(fixtures, "medium-5mb.pdf"), sizedPdf(5 * 1024 * 1024 + 32_000));
  await writeFile(path.join(fixtures, "too-big.pdf"), sizedPdf(11 * 1024 * 1024));
  await writeFile(path.join(fixtures, "notes.txt"), "это не документ");
});

test("uploads a 3-5 MB PDF and rejects oversized or unsupported files", async ({ page }) => {
  await loginAsDemo(page);
  await page.goto("/documents");
  await expect(page.getByRole("heading", { name: "Документы" })).toBeVisible();

  await page.locator('input[type="file"]').first().setInputFiles(path.join(fixtures, "medium-3mb.pdf"));
  await expect(page.getByRole("link", { name: "medium-3mb.pdf" }).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Не удалось принять файл. Проверьте формат и размер до 10 МБ.")).toHaveCount(0);

  await page.locator('input[type="file"]').first().setInputFiles(path.join(fixtures, "too-big.pdf"));
  await expect(page.getByText("Выберите непустой файл размером до 10 МБ.").first()).toBeVisible();

  await page.locator('input[type="file"]').first().setInputFiles(path.join(fixtures, "notes.txt"));
  await expect(page.getByText("Нужен PDF, DOCX или Markdown до 10 МБ").first()).toBeVisible();
});

test("accepts a 5 MB PDF and rejects oversized or unsupported uploads over HTTP", async ({ request }) => {
  const login = await request.post("/api/auth/demo");
  expect(login.ok(), await login.text()).toBeTruthy();
  const session = await request.get("/api/documents");
  expect(session.ok()).toBeTruthy();

  const accepted = await request.post("/api/documents", {
    multipart: {
      file: {
        name: "medium-5mb.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from(sizedPdf(5 * 1024 * 1024 + 8_000)),
      },
    },
  });
  expect(accepted.status(), await accepted.text()).toBe(201);

  const tooBig = await request.post("/api/documents", {
    multipart: {
      file: {
        name: "too-big.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from(sizedPdf(11 * 1024 * 1024)),
      },
    },
  });
  expect(tooBig.status()).toBe(413);
  expect(await tooBig.json()).toMatchObject({
    error: { message: "Файл больше 10 МБ. Выберите документ до 10 МБ." },
  });

  const unsupported = await request.post("/api/documents", {
    multipart: {
      file: {
        name: "notes.txt",
        mimeType: "text/plain",
        buffer: Buffer.from("это не документ"),
      },
    },
  });
  expect(unsupported.status()).toBe(415);
  expect(await unsupported.json()).toMatchObject({
    error: { message: "Нужен PDF, DOCX или Markdown до 10 МБ" },
  });
});

async function holdDocumentUpload(page: import("@playwright/test").Page) {
  let release: (() => void) | undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/documents", async (route) => {
    if (route.request().method() !== "POST") {
      await route.continue();
      return;
    }
    await held;
    await route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify({ id: "held-upload", status: "queued" }),
    });
  });
  return () => release?.();
}

test("shows an immediate loading state while a composer PDF upload is in flight", async ({ page }) => {
  const release = await holdDocumentUpload(page);
  await loginAsDemo(page);
  await page.goto("/chat");
  await expect(page.getByRole("heading", { name: "Спросите по документам" })).toBeVisible();

  await page.locator('input[type="file"]').first().setInputFiles(path.join(fixtures, "small.pdf"));

  const status = page.getByRole("status", { name: "Загрузка файла" }).first();
  await expect(status).toBeVisible();
  await expect(status).toContainText("Загрузка файла");
  await expect(status).toContainText("small.pdf");
  await expect(page).toHaveURL(/\/chat$/);

  const sidebarUpload = page.locator("[aria-label='Прикрепить файл']");
  await expect(sidebarUpload).toHaveAttribute("aria-disabled", "true");
  await expect(sidebarUpload.locator("input")).toBeDisabled();
  await expect(sidebarUpload).toHaveAttribute("aria-busy", "true");
  await expect(sidebarUpload).toHaveCSS("cursor", "progress");

  release();
  await expect(page.getByRole("heading", { name: "Документы" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("status", { name: "Загрузка файла" })).toHaveCount(0);
  const successToast = page.getByRole("dialog", { name: "Файл загружен" });
  await expect(successToast).toBeVisible();
  await expect(successToast.getByText("«small.pdf» отправлен на индексацию")).toBeVisible();
  await successToast.hover();
  const closeToast = successToast.getByRole("button", { name: "Закрыть уведомление" });
  await expect(closeToast).toBeVisible();
  expect(await closeToast.evaluate((element) => getComputedStyle(element).cursor)).toBe("pointer");
});

test("keeps the documents upload controls busy until the request finishes", async ({ page }) => {
  const release = await holdDocumentUpload(page);
  await loginAsDemo(page);
  await page.goto("/documents");
  await expect(page.getByRole("heading", { name: "Документы" })).toBeVisible();

  await page.locator('input[type="file"]').first().setInputFiles(path.join(fixtures, "small.pdf"));

  const status = page.getByRole("status", { name: "Загрузка файла" }).first();
  await expect(status).toBeVisible();
  const uploadButton = page.getByRole("main").getByRole("button", { name: "Загрузка файла" });
  await expect(uploadButton).toBeDisabled();
  await expect(uploadButton).toHaveAttribute("aria-busy", "true");
  await expect(uploadButton).toHaveCSS("cursor", "progress");

  release();
  await expect(page.getByRole("status", { name: "Загрузка файла" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Загрузить файл" })).toBeVisible();
});

test("shows chat attach loading and clears it after an upload error", async ({ page }) => {
  let release: (() => void) | undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/documents", async (route) => {
    if (route.request().method() !== "POST") {
      await route.continue();
      return;
    }
    await held;
    await route.fulfill({
      status: 500,
      contentType: "application/json",
      body: JSON.stringify({ error: { message: "Не удалось принять файл. Попробуйте ещё раз." } }),
    });
  });

  await loginAsDemo(page);
  await page.goto("/chat");
  await page
    .locator("[aria-label='Прикрепить файл'] input[type='file']")
    .setInputFiles(path.join(fixtures, "small.pdf"));

  const status = page.getByRole("status", { name: "Загрузка файла" }).first();
  await expect(status).toBeVisible();
  await expect(page.locator("[aria-label='Прикрепить файл']")).toHaveAttribute("aria-disabled", "true");

  release?.();
  await expect(page.getByText("Не удалось принять файл. Попробуйте ещё раз.").first()).toBeVisible();
  await expect(page.getByRole("status", { name: "Загрузка файла" })).toHaveCount(0);
  await expect(page.locator("[aria-label='Прикрепить файл']")).not.toHaveAttribute("aria-disabled", "true");
});

test("shows a success toast that stays visible after redirecting to documents", async ({ page }) => {
  const release = await holdDocumentUpload(page);
  await loginAsDemo(page);
  await page.goto("/chat");
  await page.locator('input[type="file"]').first().setInputFiles(path.join(fixtures, "small.pdf"));
  await expect(page.getByRole("status", { name: "Загрузка файла" }).first()).toBeVisible();
  release();
  await expect(page).toHaveURL(/\/documents$/);
  const successToast = page.getByRole("dialog", { name: "Файл загружен" });
  await expect(successToast).toBeVisible();
  await expect(successToast.getByText("«small.pdf» отправлен на индексацию")).toBeVisible();
});

test("shows an error toast when upload fails", async ({ page }) => {
  await page.route("**/api/documents", async (route) => {
    if (route.request().method() !== "POST") {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 500,
      contentType: "application/json",
      body: JSON.stringify({ error: { message: "Не удалось принять файл. Попробуйте ещё раз." } }),
    });
  });

  await loginAsDemo(page);
  await page.goto("/documents");
  await page.locator('input[type="file"]').first().setInputFiles(path.join(fixtures, "small.pdf"));
  const errorToast = page.getByRole("dialog", { name: "Не удалось принять файл. Попробуйте ещё раз." });
  await expect(errorToast).toBeVisible();
  await errorToast.hover();
  await expect(errorToast.getByRole("button", { name: "Закрыть уведомление" })).toBeVisible();
});

test("switches between documents and expenses without a loading skeleton", async ({ page }) => {
  await loginAsDemo(page);
  await page.goto("/documents");
  await expect(page.getByRole("heading", { name: "Документы" })).toBeVisible();
  await expect(page.getByLabel("Загружаю документы")).toHaveCount(0, { timeout: 30_000 });

  await page.getByRole("link", { name: "Расходы" }).click();
  await expect(page.getByRole("heading", { name: "Расходы" })).toBeVisible();
  await expect(page.getByLabel("Загружаю расходы")).toHaveCount(0, { timeout: 30_000 });

  await page.getByRole("link", { name: "Документы" }).click();
  await expect(page.getByRole("heading", { name: "Документы" })).toBeVisible();
  await expect(page.getByLabel("Загружаю документы")).toHaveCount(0);

  await page.getByRole("link", { name: "Расходы" }).click();
  await expect(page.getByRole("heading", { name: "Расходы" })).toBeVisible();
  await expect(page.getByLabel("Загружаю расходы")).toHaveCount(0);
});

function sizedPdf(targetBytes: number) {
  const base = Buffer.from(textPdf("Большой документ с текстовым слоем. Код СЕВ-41."));
  if (base.byteLength >= targetBytes) return new Uint8Array(base);
  return new Uint8Array(Buffer.concat([base, Buffer.alloc(targetBytes - base.byteLength, 0x20)]));
}
