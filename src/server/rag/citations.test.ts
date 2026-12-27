import { describe, expect, it } from "bun:test";
import { inlineFact, followUps, matchingPassage, parseCitations } from "./citations";
import { NO_ANSWER, type CitationSource } from "./types";

const sources: CitationSource[] = [1, 2].map((n) => ({
  n,
  documentId: "doc",
  chunkId: String(n),
  documentTitle: "Правила",
  heading: null,
  page: n,
  score: 0.1,
  flagged: false,
  content: "Запись открыта до 20:00.",
}));

describe("inline citations", () => {
  it("resolves markers only after the closing bracket arrives", () => {
    expect(parseCitations("До [2", sources).parts).toEqual(["До [2"]);
    const result = parseCitations("До [2] и [2].", sources);
    expect(result.parts).toEqual(["До ", sources[1], " и ", sources[1], "."]);
    expect(result.used).toEqual([sources[1]]);
    expect(result.other).toEqual([sources[0]]);
  });
  it("does not link unknown, malformed or unrelated numbers", () => {
    const text = "[1] [0] [02] [99]";
    expect(parseCitations(text, sources.slice(1)).parts).toEqual([text]);
  });
  it("recovers a named PDF citation only for a unique exact sentence on the declared page", () => {
    const source = {
      ...sources[1],
      documentTitle: "Памятка.pdf",
      content: "Правила\nПервичный приём длится 30 минут.\nДругой текст",
    };
    const text = "Первичный приём длится 30 минут.\n\n*Источник: Памятка, страница 2*";
    expect(parseCitations(text, [source]).parts).toEqual(["Первичный приём длится 30 минут ", source, "."]);
    for (const invalid of [text.replace("30", "40"), text.replace("2", "1"), text.replace("Памятка", "Цены")])
      expect(parseCitations(invalid, [source]).used).toEqual([]);
    expect(parseCitations(text, [source, { ...source, n: 3 }]).used).toEqual([]);
    expect(parseCitations(text, [{ ...source, flagged: true }]).used).toEqual([]);
  });
  it("does not endorse a refusal with citations", () => {
    expect(parseCitations(NO_ANSWER + ". [1]", sources).used).toEqual([]);
  });
  it("locates exact phrases and times without inventing matches", () => {
    expect(matchingPassage(sources[0].content, "Открыта до 20:00")).toBe("открыта до 20:00");
    expect(
      matchingPassage(
        "Запись к врачу открыта ежедневно с 07:30 до 20:00.",
        "Запись к врачу открыта до 20:00",
      ),
    ).toBe("до 20:00");
    expect(matchingPassage(sources[0].content, "В 20:00")).toBe("20:00");
    expect(matchingPassage(sources[0].content, "Приём в 10:00")).toBe("");
  });
});

it("links exact numbers and falls back for paraphrases", () => {
  expect(inlineFact("Отмена за 4 часа или раньше ", "Не позднее чем за 4 часа.")).toEqual({
    before: "Отмена ",
    label: "за 4 часа",
    after: " или раньше",
  });
  expect(inlineFact("Отмена за 4 часа ", "Отмена за 5 часов")).toBeUndefined();
});

it("suggests follow-ups only from the cited passages", () => {
  expect(followUps([], "")).toEqual([]);
  expect(
    followUps(
      [{ ...sources[0], content: "Приём длится 30 минут. При опоздании позвоните." }],
      "Сколько длится приём?",
    ),
  ).toEqual(["Что будет при опоздании?"]);
});
