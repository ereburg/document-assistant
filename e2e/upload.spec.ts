import { expect, test } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { textPdf } from "../src/server/ingest/text-document";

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
  await page.goto("/documents");
  await expect(page.getByRole("heading", { name: "Документы" })).toBeVisible();

  await page.locator('input[type="file"]').first().setInputFiles(path.join(fixtures, "medium-3mb.pdf"));
  await expect(page.getByRole("link", { name: "medium-3mb.pdf" }).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Не удалось принять файл. Проверьте формат и размер до 10 МБ.")).toHaveCount(0);

  await page.locator('input[type="file"]').first().setInputFiles(path.join(fixtures, "too-big.pdf"));
  await expect(page.getByText("Файл больше 10 МБ. Выберите документ до 10 МБ.")).toBeVisible();

  await page.locator('input[type="file"]').first().setInputFiles(path.join(fixtures, "notes.txt"));
  await expect(page.getByText("Нужен PDF, DOCX или Markdown до 10 МБ")).toBeVisible();
});

test("accepts a 5 MB PDF and rejects oversized or unsupported uploads over HTTP", async ({ request }) => {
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
  expect(await tooBig.json()).toMatchObject({ error: { message: "Файл больше 10 МБ. Выберите документ до 10 МБ." } });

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
  expect(await unsupported.json()).toMatchObject({ error: { message: "Нужен PDF, DOCX или Markdown до 10 МБ" } });
});

test("switches between documents and expenses without a loading skeleton", async ({ page }) => {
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
