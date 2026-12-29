import type { Page } from "@playwright/test";

export async function startDownload(page: Page) {
  await page.getByRole("button", { name: "Офлайн-режим", exact: true }).click();
  await page.getByRole("button", { name: /^Скачать ·/ }).click();
}
