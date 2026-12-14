"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, lastAssistantMessageIsCompleteWithApprovalResponses } from "ai";
import { AnimatePresence, motion, MotionConfig } from "motion/react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import type { ChatUIMessage, CitationSource } from "@/lib/rag/types";

type ProviderOption = {
  id: string;
  label: string;
  configured: boolean;
  supportsTools: boolean;
  supportsUsage: boolean;
};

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

const providerEvent = "da-llm-provider";

function readProvider() {
  return window.localStorage.getItem("da-llm-provider") || "auto";
}

function subscribeProvider(onChange: () => void) {
  window.addEventListener(providerEvent, onChange);
  return () => window.removeEventListener(providerEvent, onChange);
}

function rub(value: number) {
  return `${value.toFixed(4)} ₽`;
}

export function ChatPanel() {
  const provider = useSyncExternalStore(subscribeProvider, readProvider, () => "auto");
  const [providers, setProviders] = useState<ProviderOption[]>([]);
  const [transport] = useState(
    () =>
      new DefaultChatTransport<ChatUIMessage>({
        api: "/api/chat",
        body: () => ({ provider: window.localStorage.getItem("da-llm-provider") || "auto" }),
      }),
  );
  const { messages, sendMessage, stop, status, error, addToolApprovalResponse } = useChat<ChatUIMessage>({
    transport,
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithApprovalResponses,
  });
  const [input, setInput] = useState("");
  const [active, setActive] = useState<CitationSource | null>(null);
  const busy = status === "submitted" || status === "streaming";

  useEffect(() => {
    void fetch("/api/providers")
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { providers?: ProviderOption[] } | null) => {
        if (body?.providers) setProviders(body.providers);
      })
      .catch(() => undefined);
  }, []);

  return (
    <MotionConfig reducedMotion="user">
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
      <section className="flex min-h-[70vh] flex-col rounded-3xl border border-border bg-card">
        <header className="flex flex-wrap items-end justify-between gap-3 border-b border-border px-5 py-4">
          <div>
            <h1 className="text-3xl tracking-tight">Чат</h1>
            <p className="mt-1 text-sm text-muted-foreground">Спросите по загруженным документам. Ответ идёт потоком, «Стоп» прерывает генерацию.</p>
          </div>
          <label className="text-sm text-muted-foreground">
            Провайдер
            <select
              value={provider}
              className="mt-1 block rounded-2xl border border-border bg-background px-3 py-2 text-foreground"
              onChange={(event) => {
                window.localStorage.setItem("da-llm-provider", event.target.value);
                window.dispatchEvent(new Event(providerEvent));
              }}
            >
              <option value="auto">Авто</option>
              {providers.map((item) => (
                <option key={item.id} value={item.id} disabled={!item.configured}>
                  {item.label}
                  {item.configured ? "" : " (нет ключа)"}
                </option>
              ))}
            </select>
          </label>
        </header>
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
          {messages.length === 0 ? (
            <p className="text-muted-foreground">Например: «До которого часа открыта запись?» или вопрос, которого в документах нет.</p>
          ) : null}
          {messages.map((message) => {
            const citations = messageCitations(message);
            const meta = message.metadata;
            return (
              <motion.article
                key={message.id}
                className={message.role === "user" ? "ml-8" : "mr-8"}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25 }}
              >
                <p className="mb-1 text-xs uppercase tracking-wide text-muted-foreground">{message.role === "user" ? "Вы" : "Ассистент"}</p>
                <div className={message.role === "user" ? "rounded-3xl bg-muted px-4 py-3" : "rounded-3xl bg-background px-4 py-3"}>
                  <p className="whitespace-pre-wrap leading-7">{messageText(message)}</p>
                  {message.parts.map((part) => {
                    if (part.type !== "tool-create_lead") return null;
                    if (part.state === "approval-requested") {
                      return (
                        <div key={part.toolCallId} className="mt-3 rounded-2xl border border-border bg-card p-3 text-sm">
                          <p className="font-medium">Отправить заявку?</p>
                          <p className="mt-2">
                            {part.input.name}, {part.input.contact}
                          </p>
                          <p className="mt-1 text-muted-foreground">{part.input.summary}</p>
                          <div className="mt-3 flex gap-2">
                            <Button type="button" size="sm" onClick={() => addToolApprovalResponse({ id: part.approval.id, approved: true })}>
                              Отправить
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => addToolApprovalResponse({ id: part.approval.id, approved: false, reason: "Пользователь отменил заявку" })}
                            >
                              Не отправлять
                            </Button>
                          </div>
                        </div>
                      );
                    }
                    if (part.state === "output-available") {
                      return (
                        <p key={part.toolCallId} className="mt-2 text-sm text-muted-foreground">
                          {part.output.webhookStatus === "sent" ? "Заявка отправлена." : "Заявка не ушла во внешнюю систему."}
                        </p>
                      );
                    }
                    if (part.state === "output-denied") {
                      return (
                        <p key={part.toolCallId} className="mt-2 text-sm text-muted-foreground">
                          Заявка не отправлена.
                        </p>
                      );
                    }
                    return null;
                  })}
                  {status === "submitted" && message.role === "user" && message.id === messages.at(-1)?.id ? (
                    <motion.p className="mt-2 text-sm text-muted-foreground" animate={{ opacity: [0.4, 1, 0.4] }} transition={{ duration: 1.2, repeat: Infinity }}>
                      Ищу в документах…
                    </motion.p>
                  ) : null}
                </div>
                {message.role === "assistant" && meta ? (
                  <p className="mt-2 text-xs text-muted-foreground">
                    {[
                      meta.model ? `${meta.provider} · ${meta.model}` : null,
                      meta.inputTokens != null ? `${meta.inputTokens}+${meta.outputTokens ?? 0} токенов` : null,
                      meta.costRub != null ? rub(meta.costRub) : null,
                      meta.latencyMs != null ? `${(meta.latencyMs / 1000).toFixed(1)} с` : null,
                      meta.usageMissing ? "провайдер не вернул usage" : null,
                      meta.toolsUnavailable ? "инструменты недоступны у этой модели" : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                ) : null}
                {citations.length > 0 ? (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {citations.map((citation, index) => (
                      <motion.button
                        key={citation.chunkId}
                        type="button"
                        className="rounded-full border border-border bg-card px-3 py-1 text-sm hover:border-accent"
                        initial={{ opacity: 0, scale: 0.9 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ delay: index * 0.04 }}
                        onClick={() => setActive(citation)}
                      >
                        [{citation.n}]
                      </motion.button>
                    ))}
                  </div>
                ) : null}
              </motion.article>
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
        <AnimatePresence mode="wait">
        {active ? (
          <motion.div key={active.chunkId} initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
          <div className="space-y-3">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Источник [{active.n}]</p>
            <h2 className="text-2xl leading-tight">{active.documentTitle}</h2>
            <p className="text-sm text-muted-foreground">
              {active.heading ? `${active.heading} · ` : ""}
              {active.page ? `стр. ${active.page}` : "страница не указана"}
              {active.flagged ? " · помечен при индексации" : ""}
            </p>
            <p className="whitespace-pre-wrap text-sm leading-6">{active.content}</p>
            <Button type="button" variant="ghost" size="sm" onClick={() => setActive(null)}>
              Закрыть
            </Button>
          </div>
          </motion.div>
        ) : (
          <motion.p key="empty" className="text-sm text-muted-foreground" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
            Нажмите чип [1] под ответом, чтобы открыть фрагмент, документ и страницу.
          </motion.p>
        )}
        </AnimatePresence>
      </aside>
    </div>
    </MotionConfig>
  );
}
