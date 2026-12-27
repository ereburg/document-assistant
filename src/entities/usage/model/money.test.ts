import { expect, it } from "bun:test";
import { percent } from "@/shared/lib/percent";
import { money } from "./money";
it("keeps zero at zero and represents fractional charges", () => {
  expect(percent(0, 0)).toBe(0);
  expect(percent(0, 10)).toBe(0);
  expect(percent(16, 40)).toBe(40);
  expect(percent(100, 50)).toBe(100);
  expect(money(0.0001)).toContain("0,0001");
});
