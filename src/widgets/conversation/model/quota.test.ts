import { expect, it } from "bun:test";
import { countdown, isCloud, quotaLimit, type Quota } from "./quota";
const reset = "2026-12-27T00:00:00Z";
const base: Quota = { limit: 5, remaining: 3, used: 2, pending: 0, platform: "available", resetsAt: reset };
it("distinguishes personal, pending and shared limits without blocking local demo or personal keys", () => {
  expect(["auto", "assistant-fast", "demo", "ollama", "byok:openrouter"].map(isCloud)).toEqual([
    true,
    true,
    false,
    false,
    false,
  ]);
  expect(quotaLimit(base)).toBeUndefined();
  expect(quotaLimit({ ...base, remaining: 0, platform: "unconfigured" })).toBeUndefined();
  expect(quotaLimit({ ...base, remaining: 0 })).toBe("personal");
  expect(quotaLimit({ ...base, remaining: 0, pending: 2 })).toBe("pending");
  expect(quotaLimit({ ...base, platform: "daily_limit" })).toBe("daily");
  expect(quotaLimit({ ...base, platform: "minute_limit" })).toBe("minute");
});
it("rounds the remaining time up and never goes negative", () => {
  expect(countdown(reset, Date.parse(reset) - 30240000)).toBe("8 ч 24 мин");
  expect(countdown(reset, Date.parse(reset) - 1)).toBe("1 мин");
  expect(countdown(reset, Date.parse(reset) + 1000)).toBe("0 мин");
});
