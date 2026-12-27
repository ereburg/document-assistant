import { afterEach, describe, expect, it } from "bun:test";
import { readProviderId, setProviderId } from "./provider-store";

const memory = new Map<string, string>();

afterEach(() => {
  memory.clear();
  Reflect.deleteProperty(globalThis, "window");
});

describe("provider selection", () => {
  it("reads the model chosen after a switch", () => {
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: {
        localStorage: {
          getItem: (key: string) => memory.get(key) ?? null,
          setItem: (key: string, value: string) => {
            memory.set(key, value);
          },
        },
        dispatchEvent: () => true,
      },
    });
    setProviderId("demo");
    expect(readProviderId()).toBe("demo");
    setProviderId("assistant-default");
    expect(readProviderId()).toBe("assistant-default");
  });
});
