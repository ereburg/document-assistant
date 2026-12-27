import { describe, expect, it } from "bun:test";
import {
  addVisitorSpend,
  assertVisitorSpend,
  resetVisitorBudgets,
  takeVisitorBudget,
  visitorAddressKey,
} from "./visitor-budget";

describe("visitor budget", () => {
  it("caps repeated uploads from the same address", () => {
    resetVisitorBudgets();
    const key = visitorAddressKey(new Headers({ "x-forwarded-for": "203.0.113.9, 10.0.0.4" }));
    for (let index = 0; index < 8; index += 1) expect(takeVisitorBudget(key, "upload").ok).toBe(true);
    expect(takeVisitorBudget(key, "upload").ok).toBe(false);
    expect(
      takeVisitorBudget(visitorAddressKey(new Headers({ "x-real-ip": "203.0.113.10" })), "upload").ok,
    ).toBe(true);
  });

  it("keeps the spend cap for the same address after a new browser session", () => {
    resetVisitorBudgets();
    const key = visitorAddressKey(new Headers({ "x-real-ip": "198.51.100.8" }));
    expect(assertVisitorSpend(key, 1).ok).toBe(true);
    addVisitorSpend(key, 1);
    expect(assertVisitorSpend(key, 1).ok).toBe(false);
  });
});
