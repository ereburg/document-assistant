import { describe, expect, it } from "bun:test";
import type { UIMessage } from "ai";
import {
  isFollowUpQuestion,
  isOverviewQuestion,
  previousCitationChunkIds,
  previousSubstantiveQuestion,
} from "./query-context";

function user(text: string): UIMessage {
  return { id: text, role: "user", parts: [{ type: "text", text }] };
}

describe("chat retrieval context", () => {
  it("treats overview and follow-up questions separately from off-topic questions", () => {
    expect(isOverviewQuestion("А что там есть?")).toBe(true);
    expect(isOverviewQuestion("Какие документы есть?")).toBe(true);
    expect(isOverviewQuestion("Что в загруженных документах?")).toBe(true);
    expect(isFollowUpQuestion("Не понял")).toBe(true);
    expect(isFollowUpQuestion("подробнее")).toBe(true);
    expect(isFollowUpQuestion("Какая погода в Токио?")).toBe(false);
    expect(isOverviewQuestion("Какая погода в Токио?")).toBe(false);
    expect(isFollowUpQuestion("А что там с погодой в Токио?")).toBe(false);
    expect(isOverviewQuestion("А что там с погодой в Токио?")).toBe(false);
    expect(isFollowUpQuestion("Что есть в Токио интересного?")).toBe(false);
    expect(isOverviewQuestion("Что есть в Токио интересного?")).toBe(false);
  });

  it("finds the previous subject across a sequence of clarification requests", () => {
    const followUp = [user("Какой телефон у регистратуры?"), user("А что там есть?"), user("Не понял")];
    expect(previousSubstantiveQuestion(followUp)).toBe("Какой телефон у регистратуры?");
  });

  it("returns null when every earlier user turn is a follow-up", () => {
    expect(previousSubstantiveQuestion([user("Не понял"), user("подробнее")])).toBeNull();
  });

  it("keeps only valid citation chunk ids and caps them at 8", () => {
    const ids = Array.from(
      { length: 9 },
      (_, index) => `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
    );
    const messages: UIMessage[] = [
      {
        id: "a1",
        role: "assistant",
        parts: [
          {
            type: "data-citations",
            data: [
              { chunkId: "not-a-uuid", content: "подмена", documentTitle: "fake.md" },
              ...ids.map((chunkId) => ({ chunkId, content: "подмена", documentTitle: "fake.md" })),
            ],
          } as UIMessage["parts"][number],
        ],
      },
    ];
    expect(previousCitationChunkIds(messages)).toEqual(ids.slice(0, 8));
  });
});

it("recognizes polite clarifications without treating new subjects as follow-ups", () => {
  for (const q of [
    "Не совсем понял",
    "Я не до конца поняла",
    "Поясни, пожалуйста",
    "Объясните простыми словами",
    "Можно подробнее?",
    "Что это значит?",
  ])
    expect(isFollowUpQuestion(q)).toBe(true);
  for (const q of [
    "Поясни условия возврата",
    "Не понял, какой адрес?",
    "Сколько стоит обзор документов?",
    "Что в документах про парковку?",
  ]) {
    expect(isFollowUpQuestion(q)).toBe(false);
    expect(isOverviewQuestion(q)).toBe(false);
  }
  for (const q of [
    "Дай краткий обзор всех документов",
    "Покажи список файлов",
    "Что в этом документе?",
    "О чём эти файлы?",
    "Какие файлы я загрузил?",
  ])
    expect(isOverviewQuestion(q)).toBe(true);
});
it("does not resurrect citations from before an unanswered turn", () => {
  expect(
    previousCitationChunkIds([
      {
        id: "a",
        role: "assistant",
        parts: [{ type: "data-citations", data: [{ chunkId: crypto.randomUUID() }] }],
      },
      { id: "b", role: "assistant", parts: [{ type: "text", text: "Нет ответа" }] },
    ]),
  ).toEqual([]);
});
