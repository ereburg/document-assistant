import { expect, it } from "bun:test";
import { nextPath } from "./next-path";

it("keeps local deep links and falls back to chat for unrelated destinations", () => {
  expect(nextPath("/documents/123?q=test#page")).toBe("/documents/123?q=test#page");
  for (const value of [
    null,
    "https://outside.example",
    "//outside.example",
    "/login",
    "/api/auth",
    "/documents/../login",
  ])
    expect(nextPath(value)).toBe("/chat");
});
