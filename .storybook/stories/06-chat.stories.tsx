import { SourceExample, turn } from "./source-example";
import "../../apps/browser/workspace.css";
import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { ChatMessage } from "@/widgets/conversation/ui/chat-message";
import { Examples, LibraryActions, Welcome } from "@/widgets/conversation/ui/welcome";
import { Button } from "@/shared/ui/button";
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
function Conversation({ message, prompt }: { message: ChatUIMessage; prompt?: string }) {
  const [active, open] = useState<Selection | null>(null);
  const props = { active, open, approve: () => {} };
  return (
    <div className="catalog-stack">
      <ChatMessage
        {...props}
        message={prompt ? { ...question, parts: [{ type: "text", text: prompt }] } : question}
      />
      <ChatMessage {...props} message={message} />
      {active && (
        <section aria-label="Фрагмент документа" className="catalog-panel catalog-stack">
          <strong>
            {active.source.documentTitle}
            {active.source.page ? " · стр. " + active.source.page : ""}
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

function EmptyChat() {
  const [action, report] = useState("");
  return (
    <div className="catalog-stack">
      <Welcome state="empty" />
      <LibraryActions
        state="empty"
        add={() => report("Откроется выбор файла на устройстве.")}
        examples={() => report("Откроется чат по примерам.")}
        retry={() => {}}
      />
      <p role="status">{action}</p>
    </div>
  );
}
export const EmptyChatStart: Story = {
  name: "Server · до загрузки первого документа",
  render: () => <EmptyChat />,
};

export const SeveralCitations: Story = {
  name: "Server · две цитаты и дополнительный фрагмент",
  render: () => (
    <Conversation
      message={{
        ...answer,
        parts: [
          { type: "text", text: "Первичный приём длится 30 минут [1]. Повторный приём длится 20 минут [2]." },
          {
            type: "data-citations",
            data: [
              source,
              {
                ...source,
                n: 2,
                documentId: "prices",
                chunkId: "repeat",
                page: 7,
                heading: "Повторный приём",
                documentTitle: "Клиника · тарифы и продолжительность консультаций.pdf",
                content: "Повторный приём длится 20 минут.",
              },
              {
                ...source,
                n: 3,
                documentId: "rules",
                chunkId: "rules",
                page: null,
                heading: "Перенос записи",
                documentTitle: "Правила.md",
                content: "Предупредите администратора за сутки.",
              },
            ],
          },
        ],
      }}
    />
  ),
};
export const SourceParity: Story = {
  name: "Web и Server · один документ",
  render: (_, context) => (
    <div className="catalog-stack">
      <section>
        <h2 className="catalog-label">Контекст Web</h2>
        <div
          className={context.globals.theme === "dark" ? "web frame dark" : "web frame"}
          style={{ height: "auto", display: "block", padding: 6 }}
        >
          <SourceExample />
        </div>
      </section>
      <section>
        <h2 className="catalog-label">Контекст Server</h2>
        <Conversation
          prompt={turn.question}
          message={{
            ...answer,
            parts: [
              { type: "text", text: "Результаты анализов выдают в кабинете 214 на втором этаже [1]." },
              {
                type: "data-citations",
                data: [{ ...source, heading: "Результаты анализов", content: turn.source.hit.quote }],
              },
            ],
          }}
        />
      </section>
    </div>
  ),
};
