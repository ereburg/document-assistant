import { afterEach, describe, expect, it, vi } from "bun:test";
import { runWithoutColorTransition, themeTransitionBlocker } from "./theme-transition";

afterEach(() => {
  vi.useRealTimers();
});

describe("runWithoutColorTransition", () => {
  it("blocks transitions only while the theme class changes", () => {
    vi.useFakeTimers();
    const order: string[] = [];
    const removed: string[] = [];
    const style = {
      text: "",
      appendChild(node: { textContent: string }) {
        style.text = node.textContent;
      },
      remove() {
        removed.push(style.text);
      },
    };
    const doc = {
      head: {
        appendChild() {
          order.push("append");
        },
      },
      body: {},
      documentElement: {},
      createElement() {
        return style;
      },
      createTextNode(text: string) {
        return { textContent: text };
      },
      defaultView: {
        getComputedStyle() {
          order.push("flush");
          return {};
        },
        setTimeout,
      },
    } as unknown as Document;

    runWithoutColorTransition(() => {
      order.push("apply");
    }, doc);

    expect(order).toEqual(["append", "apply", "flush"]);
    expect(style.text).toBe(themeTransitionBlocker);
    expect(removed).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(removed).toEqual([themeTransitionBlocker]);
  });
});
