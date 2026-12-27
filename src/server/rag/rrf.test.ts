import { describe, expect, it } from "bun:test";
import { reciprocalRankFusion } from "./rrf";

describe("reciprocalRankFusion", () => {
  it("ranks a chunk found by both legs above a chunk found by one", () => {
    const fused = reciprocalRankFusion(
      [
        [
          { id: "a", item: "a" },
          { id: "b", item: "b" },
        ],
        [{ id: "b", item: "b" }],
      ],
      60,
    );
    expect(fused[0]?.id).toBe("b");
    expect(fused[0]?.score).toBeCloseTo(1 / 61 + 1 / 61);
  });
});

it("breaks score ties in primary rank order even after reindexing", () => {
  const a = { id: "z", item: "primary" },
    b = { id: "a", item: "secondary" };
  expect(
    reciprocalRankFusion([
      [a, b],
      [b, a],
    ]).map((hit) => hit.item),
  ).toEqual(["primary", "secondary"]);
});
