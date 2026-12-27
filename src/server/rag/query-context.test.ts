import { describe, expect, it } from "bun:test";
import type { UIMessage } from "ai";
import {
  buildRetrievalQuery,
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

  it("adds the previous user question only for a follow-up", () => {
    const followUp = [user("Какой телефон у регистратуры?"), user("А что там есть?"), user("Не понял")];
    expect(buildRetrievalQuery(followUp)).toContain("телефон");
    expect(buildRetrievalQuery(followUp)).toContain("Не понял");

    const offTopic = [user("Какой телефон у регистратуры?"), user("Какая погода в Токио?")];
    expect(buildRetrievalQuery(offTopic)).toBe("Какая погода в Токио?");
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
