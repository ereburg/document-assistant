import { expect, test } from "@playwright/test";

for (const width of [390, 1280]) {
  test("История Server · действия с одноимёнными диалогами по id " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ colorScheme: width === 390 ? "light" : "dark" });
    expect((await page.request.post("/api/auth/demo")).ok()).toBe(true);
    const title = "Как получить результаты?";
    const chats = ["first", "second"].map((externalId, index) => ({
      externalId,
      title,
      updatedAt: new Date(Date.UTC(2026, 1, 1, 10, index)).toISOString(),
    }));
    const calls: string[] = [];
    await page.route(/\/api\/chats(\?.*)?$/, (route) => {
      const query = new URL(route.request().url()).searchParams.get("q") ?? "";
      return route.fulfill({
        json: { chats: chats.filter((row) => row.title.includes(query)), nextCursor: null },
      });
    });
    await page.route(/\/api\/chats\/(first|second)$/, (route) => {
      const request = route.request();
      const id = new URL(request.url()).pathname.split("/").at(-1);
      calls.push(request.method() + " " + id);
      if (calls.length === 1) return route.fulfill({ status: 503 });
      const index = chats.findIndex((item) => item.externalId === id);
      if (request.method() === "PATCH") chats[index].title = request.postDataJSON().title;
      else if (request.method() === "DELETE") chats.splice(index, 1);
      return route.fulfill({ json: { ok: true } });
    });
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    const open = async () => {
      if (width === 390) await button("Открыть меню").click();
    };
    await page.goto("/chat");
    await open();
    const actions = button("Действия с диалогом «" + title + "»");
    await expect(actions).toHaveCount(2);
    await actions.last().click();
    await page.getByRole("menuitem", { name: "Переименовать диалог" }).click();
    const input = page.getByLabel("Название диалога");
    await input.fill("Результаты");
    await button("Сохранить").click();
    await expect(input).toHaveValue("Результаты");
    await button("Повторить").click();
    await expect(actions).toHaveCount(1);
    await actions.click();
    await page.getByRole("menuitem", { name: "Удалить диалог" }).click();
    await button("Отмена").click();
    await expect(actions).toBeFocused();
    expect(calls).toEqual(["PATCH second", "PATCH second"]);
    await page.reload();
    await open();
    await expect(button("Результаты")).toHaveCount(1);
    await actions.click();
    await page.getByRole("menuitem", { name: "Удалить диалог" }).click();
    await button("Удалить").click();
    await expect(actions).toHaveCount(0);
    expect(calls.at(-1)).toBe("DELETE first");
    await expect(button("Результаты")).toBeVisible();
  });
}
