import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { ChatMessage } from "@/widgets/conversation/ui/chat-message";
import { Examples, Welcome } from "@/widgets/conversation/ui/welcome";
import { Button } from "@/shared/ui/context/button";
import type { Selection } from "@/widgets/conversation/ui/source-panel";
import { NO_ANSWER, type ChatUIMessage, type CitationSource } from "@/entities/chat-message";

export default { title: "Сценарии/Чат" } satisfies Meta;
type Story = StoryObj;
const source: CitationSource = {
  n: 1,
  chunkId: "paragraph",
  documentId: "memo",
  documentTitle: "Памятка пациента.pdf",
  page: 2,
  content: "Первичный приём длится 30 минут. Приходите за 10 минут до начала.",
  heading: "Первичный приём",
  flagged: false,
  score: 1,
};
const question: ChatUIMessage = {
  role: "user",
  id: "question",
  parts: [{ type: "text", text: "Сколько длится первичный приём?" }],
};
const answer: ChatUIMessage = {
  role: "assistant",
  id: "catalog",
  metadata: { model: "Демо", provider: "Контекст", latencyMs: 430 },
  parts: [
    { type: "text", text: "Первичный приём длится 30 минут [1]." },
    { type: "data-citations", data: [source] },
  ],
};
function Conversation({ message }: { message: ChatUIMessage }) {
  const [active, open] = useState<Selection | null>(null);
  const props = { active, open, approve: () => {} };
  return (
    <div className="catalog-stack">
      <ChatMessage {...props} message={question} />
      <ChatMessage {...props} message={message} />
      {active && (
        <section aria-label="Фрагмент документа" className="catalog-panel catalog-stack">
          <strong>
            {active.source.documentTitle} · стр. {active.source.page}
          </strong>
          <p>{active.source.content}</p>
          <div>
            <Button
              variant="outline"
              onClick={() => {
                active.trigger.focus();
                open(null);
              }}
            >
              Закрыть цитату
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}
export const Cited: Story = { name: "Ответ с цитатой", render: () => <Conversation message={answer} /> };
export const Refusal: Story = {
  name: "Нет подтверждения",
  render: () => <Conversation message={{ ...answer, parts: [{ type: "text", text: NO_ANSWER }] }} />,
};
export const Missing: Story = {
  name: "Источник удалён",
  render: () => (
    <Conversation
      message={{
        ...answer,
        metadata: { missingSources: [1] },
        parts: [{ type: "text", text: "Первичный приём длится 30 минут." }],
      }}
    />
  ),
};
function Start() {
  const [value, set] = useState("");
  return (
    <div className="catalog-stack">
      <Welcome />
      <Examples ask={set} />
      <p role="status">{value}</p>
    </div>
  );
}
export const NewChat: Story = { name: "Начало диалога", render: () => <Start /> };
