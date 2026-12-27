import { expect, it } from "bun:test";
import { canImport } from "./fsd.mjs";

it("limits each entity bridge to its named consumer", () => {
  const bridge = "entities/source/@x/chat-message";
  expect(canImport("entities/chat-message/model/types.ts", bridge, true)).toBe(true);
  expect(canImport("entities/document/index.ts", bridge, true)).toBe(false);
  expect(canImport("entities/chat/index.ts", "entities/chat-message", true)).toBe(false);
  expect(canImport("server/db/schema.ts", "entities/session", true)).toBe(true);
  expect(canImport("server/db/schema.ts", "entities/session", false)).toBe(false);
  expect(canImport("server/db/schema.ts", "entities/session/model/types", true)).toBe(false);
});
