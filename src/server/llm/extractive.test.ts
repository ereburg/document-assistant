import { describe, expect, it } from "bun:test";
import { NO_ANSWER } from "@/entities/chat-message";
import type { CitationSource } from "@/entities/source";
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

  it("keeps a short time with its citation without selecting the scan heading", () => {
    const scan = { ...source, page: 2, content: "Правила записи\nЗапись открыта до 20:00." };
    expect(composeExtractiveAnswer("До которого часа открыта запись?", [scan])).toBe(
      "Запись открыта до 20:00. [1]",
    );
    expect(composeExtractiveAnswer("Какие правила?", [scan])).toBe(NO_ANSWER);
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

it("prefers an exact tariff to unrelated visits and avoids duplicated evidence", () => {
  const price = "Приём невролога — 3 100 ₽.";
  const tariff = { ...source, content: "Терапевт, первичный приём — 2 400 ₽.\n" + price };
  expect(composeExtractiveAnswer("Сколько стоит приём невролога?", [tariff, tariff])).toBe(price + " [1]");
  const content = "Приём терапевта — руб. 500.";
  expect(composeExtractiveAnswer("Сколько стоит приём терапевта?", [{ ...source, content }])).toBe(
    content + " [1]",
  );
});

it("keeps the reporting heading with its figure without borrowing an annual figure", () => {
  const ask = (content: string) =>
    composeExtractiveAnswer("Какая выручка за квартал?", [{ ...source, content }]);
  const fact = "Показатели за квартал. Выручка составила 17 431 рубль.";
  expect(ask(fact)).toBe(fact + " [1]");
  expect(ask("Показатели за квартал. Выручка за год составила 8 841 рубль.")).toBe(NO_ANSWER);
  expect(ask("Показатели за квартал. Выручка в январе составила 100 рублей.")).toBe(NO_ANSWER);
  expect(ask("Показатели за квартал. Расходы составили 17 431 рубль.")).toBe(NO_ANSWER);
});

it("keeps the requested interval when a passage contains figures for different periods", () => {
  const report = {
    ...source,
    content: "Выручка за год составила 8 841 рубль. Выручка за квартал составила 17 431 рубль.",
  };
  const answer = composeExtractiveAnswer("Какая выручка за квартал?", [report]);
  expect(answer).toContain("17 431");
  expect(answer).not.toContain("8 841");
});
