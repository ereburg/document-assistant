import { describe, expect, it } from "bun:test";
import { NO_ANSWER } from "@/entities/chat-message/model/no-answer";
import type { CitationSource } from "@/entities/source/model/types";
import { composeExtractiveAnswer, parseLeadRequest } from "./extractive";

const source: CitationSource = {
  n: 1,
  chunkId: "c",
  documentId: "d",
  documentTitle: "pravila.md",
  heading: "Запись",
  page: null,
  content:
    "Запись к врачу открыта ежедневно с 07:30 до 20:00. Отмена записи бесплатна не позднее чем за 4 часа.",
  score: 1,
  flagged: false,
};

describe("composeExtractiveAnswer", () => {
  it("quotes the sentence that shares words with the question and marks the source", () => {
    const answer = composeExtractiveAnswer("До которого часа открыта запись к врачу?", [source]);
    expect(answer).toContain("07:30 до 20:00");
    expect(answer).toContain("[1]");
  });

  it("refuses when no fragment shares the question words", () => {
    expect(composeExtractiveAnswer("Есть ли у клиники парковка?", [source])).toBe(NO_ANSWER);
  });
});

describe("parseLeadRequest", () => {
  it("reads a booking with a name and a phone", () => {
    expect(parseLeadRequest("Запиши Анну, +7 900 000-00-00, будний день после 18:00")).toEqual({
      name: "Анну",
      contact: "+7 900 000-00-00",
      summary: "Запиши Анну, +7 900 000-00-00, будний день после 18:00",
    });
  });

  it("ignores a question that is not a booking", () => {
    expect(parseLeadRequest("До которого часа открыта запись?")).toBeNull();
  });
});
