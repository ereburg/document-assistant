import { expect, it } from "bun:test";
import { pdfMatch } from "./pdf-match";

it("maps a citation across lines and ligatures to original UTF-16 offsets", () => {
  expect(pdfMatch(["До ", "20:", "00", "\u00a0ofﬁce."], "До 20:00 office.", 3, 15)).toEqual([
    { index: 1, from: 0, to: 3 },
    { index: 2, from: 0, to: 2 },
    { index: 3, from: 0, to: 6 },
  ]);
});
it("uses the chunk to distinguish repeated values and declines ambiguous matches", () => {
  const text = ["Было 500. Стало 500."];
  expect(pdfMatch(text, "Стало 500.", 6, 9)).toEqual([{ index: 0, from: 16, to: 19 }]);
  expect(pdfMatch(text, "500")).toEqual([]);
  expect(pdfMatch(text, "Стало 600.")).toEqual([]);
  expect(pdfMatch([], "   ")).toEqual([]);
});
