import { expect, test } from "@playwright/test";
import { loginAsDemo } from "./login";

const viewports = [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
] as const;

test.describe("theme switch", () => {
  for (const viewport of viewports) {
    test(`changes every sampled color in one frame at ${viewport.width}px`, async ({ page }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.addInitScript(() => localStorage.setItem("theme", "light"));
      await loginAsDemo(page);
      await page.goto("/chat");

      await expect(page.getByRole("button", { name: "Тёмная тема" })).toBeVisible();

      for (const target of ["dark", "light"] as const) {
        const result = await page.evaluate(async (next) => {
          const styleOf = (element: Element | null) => {
            if (!element) return null;
            const style = getComputedStyle(element);
            return { bg: style.backgroundColor, color: style.color, border: style.borderTopColor };
          };
          const read = () => ({
            dark: document.documentElement.classList.contains("dark"),
            body: styleOf(document.body),
            sidebar: styleOf(document.querySelector("[data-sidebar='sidebar']")),
            header: styleOf(document.querySelector("header")),
            chip: styleOf(
              [...document.querySelectorAll("button")].find((button) =>
                button.textContent?.includes("До которого часа"),
              ) ?? null,
            ),
          });
          const before = read();
          const label = next === "dark" ? "Тёмная тема" : "Светлая тема";
          const button = Array.from(document.querySelectorAll(`button[aria-label="${label}"]`)).find(
            (b) => b.getClientRects().length,
          );
          if (!(button instanceof HTMLButtonElement)) throw new Error(`missing theme button ${label}`);
          button.click();
          const sync = read();
          const frame = await new Promise<ReturnType<typeof read>>((resolve) => {
            requestAnimationFrame(() => requestAnimationFrame(() => resolve(read())));
          });
          await new Promise((resolve) => setTimeout(resolve, 400));
          const later = read();
          const themeButton = document.querySelector("button[aria-label$='тема']");
          const chip = [...document.querySelectorAll("button")].find((node) =>
            node.textContent?.includes("До которого часа"),
          );
          return {
            before,
            sync,
            frame,
            later,
            themeTransition: themeButton ? getComputedStyle(themeButton).transitionProperty : "",
            chipTransition: chip ? getComputedStyle(chip).transitionProperty : "",
            blocker: [...document.querySelectorAll("style")].some(
              (node) => node.textContent === "*,*::before,*::after{transition:none!important}",
            ),
          };
        }, target);

        expect(result.sync.dark).toBe(target === "dark");
        expect(result.sync.body).not.toEqual(result.before.body);
        expect(result.frame.body).toEqual(result.later.body);
        expect(result.frame.header).toEqual(result.later.header);
        expect(result.frame.chip).toEqual(result.later.chip);
        expect(result.sync.chip).toEqual(result.later.chip);
        if (viewport.width >= 768) {
          expect(result.frame.sidebar).toEqual(result.later.sidebar);
          expect(result.sync.sidebar).not.toEqual(result.before.sidebar);
        }
        expect(result.blocker).toBe(false);
        expect(result.themeTransition).not.toBe("none");
        expect(result.chipTransition).toContain("color");
      }
    });
  }

  test("keeps the reduced-motion rule after a toggle", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "light" });
    await page.addInitScript(() => localStorage.setItem("theme", "light"));
    await loginAsDemo(page);
    await page.goto("/chat");
    await page.getByRole("button", { name: "Тёмная тема" }).click();
    await expect(page.getByRole("button", { name: "Светлая тема" })).toBeVisible();
    const motion = await page
      .getByRole("button", { name: "До которого часа открыта запись?" })
      .evaluate((element) => ({
        matches: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
        duration: getComputedStyle(element).transitionDuration,
      }));
    expect(motion.matches).toBe(true);
    expect(motion.duration.split(",")[0]?.trim()).toMatch(/^(?:0\.01ms|0\.00001s|1e-05s)$/);
  });
});
