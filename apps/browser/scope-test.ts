import type { Page } from "@playwright/test";

export const scopeButton = (page: Page) => page.getByRole("button", { name: / · Выбрать документы$/ });

async function openScope(page: Page) {
  await scopeButton(page).click();
  const dialog = page.getByRole("dialog", { name: "Выбор документов" });
  await dialog.waitFor();
  return dialog;
}

export async function selectFile(page: Page, name: string) {
  const dialog = await openScope(page);
  await dialog.getByRole("checkbox", { name, exact: true }).check();
  await dialog.getByRole("button", { name: "Применить · 1" }).click();
  await dialog.waitFor({ state: "hidden" });
}

export async function scopeFiles(page: Page) {
  const dialog = await openScope(page);
  const names = await dialog.locator("label").allTextContents();
  await dialog.getByRole("button", { name: "Закрыть" }).click();
  return names;
}
