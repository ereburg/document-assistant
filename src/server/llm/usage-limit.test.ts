import { describe, expect, it } from "vitest";
import { globalDailyLimitRub } from "./usage";

describe("globalDailyLimitRub", () => {
  it("caps the whole hosted demo above one browser session", () => {
    expect(globalDailyLimitRub(50)).toBe(500);
  });
});
