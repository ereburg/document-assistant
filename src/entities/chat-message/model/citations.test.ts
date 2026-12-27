import { describe, expect, it } from "bun:test";
import { NO_ANSWER } from "./no-answer";
import { citedSources } from "./citations";
import type { CitationSource } from "@/entities/source/@x/chat-message";

function source(n: number): CitationSource {
  return {
    n,
    chunkId: `c${n}`,
    documentId: "d",
    documentTitle: "rules.md",
    heading: null,
    page: null,
    content: "text",
    score: 1,
    flagged: false,
  };
}

describe("citedSources", () => {
  const sources = [source(1), source(2)];

  it("keeps only markers present in the answer", () => {
    expect(citedSources("Запись открыта до 20:00 [2].", sources).map((item) => item.n)).toEqual([2]);
  });

  it("hides every source when the answer says the documents do not contain it", () => {
    expect(citedSources(`${NO_ANSWER}. [1]`, sources)).toEqual([]);
  });

  it("shows nothing before a citation has been streamed", () => {
    expect(citedSources("Запись открыта до 20:00", sources)).toEqual([]);
  });
});
