"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import type { ChatUIMessage, CitationSource } from "@/lib/rag/types";

function messageText(message: ChatUIMessage) {
  return message.parts
    .filter((part) => part.type === "text")
    .map((part) => part.text)
    .join("");
}

function messageCitations(message: ChatUIMessage): CitationSource[] {
  const part = message.parts.find((item) => item.type === "data-citations");
  return part?.type === "data-citations" ? part.data : [];
}

export function ChatPanel() {
  const transport = useMemo(() => new DefaultChatTransport({ api: "/api/chat" }), []);
  const { messages, sendMessage, stop, status, error } = useChat<ChatUIMessage>({ transport });
  const [input, setInput] = useState("");
  const [active, setActive] = useState<CitationSource | null>(null);
  const busy = status === "submitted" || status === "streaming";

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
      <section className="flex min-h-[70vh] flex-col rounded-3xl border border-border bg-card">
        <header className="border-b border-border px-5 py-4">
          <h1 className="text-3xl tracking-tight">Чат</h1>
          <p className="mt-1 text-sm text-muted-foreground">Спросите по загруженным документам. Ответ идёт потоком, «Стоп» прерывает генерацию.</p>
        </header>
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
          {messages.length === 0 ? (
            <p className="text-muted-foreground">Например: «До которого часа открыта запись?» или вопрос, которого в документах нет.</p>
          ) : null}
          {messages.map((message) => {
            const citations = messageCitations(message);
            return (
              <article key={message.id} className={message.role === "user" ? "ml-8" : "mr-8"}>
                <p className="mb-1 text-xs uppercase tracking-wide text-muted-foreground">{message.role === "user" ? "Вы" : "Ассистент"}</p>
                <div className={message.role === "user" ? "rounded-3xl bg-muted px-4 py-3" : "rounded-3xl bg-background px-4 py-3"}>
                  <p className="whitespace-pre-wrap leading-7">{messageText(message)}</p>
                  {status === "submitted" && message.role === "user" && message.id === messages.at(-1)?.id ? (
                    <p className="mt-2 text-sm text-muted-foreground">Ищу в документах…</p>
                  ) : null}
                </div>
                {citations.length > 0 ? (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {citations.map((citation) => (
                      <button
                        key={citation.chunkId}
                        type="button"
                        className="rounded-full border border-border bg-card px-3 py-1 text-sm hover:border-accent"
                        onClick={() => setActive(citation)}
                      >
                        [{citation.n}]
                      </button>
                    ))}
                  </div>
                ) : null}
              </article>
            );
          })}
          {error ? <p className="rounded-2xl bg-danger/10 px-4 py-3 text-sm text-danger">{error.message}</p> : null}
        </div>
        <form
          className="flex gap-2 border-t border-border p-4"
          onSubmit={(event) => {
            event.preventDefault();
            const text = input.trim();
            if (!text || busy) return;
            setInput("");
            void sendMessage({ text });
          }}
        >
          <textarea
            value={input}
            onChange={(event) => setInput(event.target.value)}
            rows={2}
            placeholder="Вопрос по документам"
            className="min-h-12 flex-1 resize-none rounded-2xl border border-border bg-background px-3 py-2 text-sm outline-none focus:border-accent"
          />
          {busy ? (
            <Button type="button" variant="danger" onClick={() => stop()}>
              Стоп
            </Button>
          ) : (
            <Button type="submit">Спросить</Button>
          )}
        </form>
      </section>
      <aside className="rounded-3xl border border-border bg-card p-5 lg:sticky lg:top-6 lg:h-fit">
        {active ? (
          <div className="space-y-3">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Источник [{active.n}]</p>
            <h2 className="text-2xl leading-tight">{active.documentTitle}</h2>
            <p className="text-sm text-muted-foreground">
              {active.heading ? `${active.heading} · ` : ""}
              {active.page ? `стр. ${active.page}` : "страница не указана"}
            </p>
            <p className="whitespace-pre-wrap text-sm leading-6">{active.content}</p>
            <Button type="button" variant="ghost" size="sm" onClick={() => setActive(null)}>
              Закрыть
            </Button>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Нажмите чип [1] под ответом, чтобы открыть фрагмент, документ и страницу.</p>
        )}
      </aside>
    </div>
  );
}
