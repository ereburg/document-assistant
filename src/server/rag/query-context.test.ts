import { describe, expect, it } from "vitest";
import type { UIMessage } from "ai";
import { buildRetrievalQuery, isFollowUpQuestion, isOverviewQuestion } from "./query-context";

function user(text: string): UIMessage {
  return { id: text, role: "user", parts: [{ type: "text", text }] };
}

describe("chat retrieval context", () => {
  it("treats overview and follow-up questions separately from off-topic questions", () => {
    expect(isOverviewQuestion("А что там есть?")).toBe(true);
    expect(isOverviewQuestion("Какие документы есть?")).toBe(true);
    expect(isFollowUpQuestion("Не понял")).toBe(true);
    expect(isFollowUpQuestion("Какая погода в Токио?")).toBe(false);
    expect(isOverviewQuestion("Какая погода в Токио?")).toBe(false);
  });

  it("adds the previous user question only for a follow-up", () => {
    const followUp = [user("Какой телефон у регистратуры?"), user("А что там есть?"), user("Не понял")];
    expect(buildRetrievalQuery(followUp)).toContain("телефон");
    expect(buildRetrievalQuery(followUp)).toContain("Не понял");

    const offTopic = [user("Какой телефон у регистратуры?"), user("Какая погода в Токио?")];
    expect(buildRetrievalQuery(offTopic)).toBe("Какая погода в Токио?");
  });
});
