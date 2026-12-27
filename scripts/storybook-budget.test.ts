import { expect, it } from "bun:test";
import { chunkLimit } from "../.storybook/budget.mjs";

it("allows only standalone axe-core to exceed the Storybook JS limit", () => {
  const axe = "/project/node_modules/axe-core/axe.js";
  expect(chunkLimit([axe])).toBe(700_000);
  expect(chunkLimit([axe, "app.ts"])).toBe(500_000);
  expect(chunkLimit(["/project/src/axe-core/axe.js"])).toBe(500_000);
  expect(chunkLimit(["storybook/dist/preview/runtime.js"])).toBe(500_000);
  expect(chunkLimit([])).toBe(500_000);
});
