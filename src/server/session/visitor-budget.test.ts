import { describe, expect, it } from "vitest";
import { resetVisitorBudgets, takeVisitorBudget, visitorAddressKey } from "./visitor-budget";

describe("visitor budget", () => {
  it("caps repeated uploads from the same address", () => {
    resetVisitorBudgets();
    const key = visitorAddressKey(new Headers({ "x-forwarded-for": "203.0.113.9, 10.0.0.4" }));
    for (let index = 0; index < 8; index += 1) expect(takeVisitorBudget(key, "upload").ok).toBe(true);
    expect(takeVisitorBudget(key, "upload").ok).toBe(false);
    expect(takeVisitorBudget(visitorAddressKey(new Headers({ "x-real-ip": "203.0.113.10" })), "upload").ok).toBe(true);
  });
});
