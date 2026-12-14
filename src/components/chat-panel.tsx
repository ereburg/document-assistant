"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, lastAssistantMessageIsCompleteWithApprovalResponses } from "ai";
import { ArrowDownIcon } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupTextarea } from "@/components/ui/input-group";
import { Marker, MarkerContent } from "@/components/ui/marker";
import { Message, MessageContent, MessageFooter, MessageHeader } from "@/components/ui/message";
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "@/components/ui/message-scroller";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { ChatUIMessage, CitationSource } from "@/lib/rag/types";

type ProviderOption = {
  id: string;
  label: string;
  configured: boolean;
  supportsTools: boolean;
  supportsUsage: boolean;
};

const suggestions = ["До которого часа открыта запись?", "Какой телефон у регистратуры?"];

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

function useDesktop() {
  return useSyncExternalStore(
    (onStoreChange) => {
      const media = window.matchMedia("(min-width: 768px)");
      media.addEventListener("change", onStoreChange);
      return () => media.removeEventListener("change", onStoreChange);
    },
    () => window.matchMedia("(min-width: 768px)").matches,
    () => true,
  );
}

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

function storeProvider(value: string) {
  window.localStorage.setItem("da-llm-provider", value);
  window.dispatchEvent(new Event(providerEvent));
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
  const desktop = useDesktop();
  const busy = status === "submitted" || status === "streaming";
  const last = messages.at(-1);
  const waitingForText = busy && (last?.role === "user" || (last?.role === "assistant" && messageText(last).length === 0));

  useEffect(() => {
    void fetch("/api/providers")
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { providers?: ProviderOption[] } | null) => {
        if (body?.providers) setProviders(body.providers);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!active || desktop) return;
    const viewport = document.querySelector("[data-slot='message-scroller-viewport']");
    if (!(viewport instanceof HTMLElement)) return;
    const frame = requestAnimationFrame(() => {
      const slack = viewport.scrollHeight - viewport.clientHeight;
      viewport.scrollTop = slack > 24 ? viewport.scrollHeight : 0;
    });
    return () => cancelAnimationFrame(frame);
  }, [active, desktop]);

  function ask(text: string) {
    const question = text.trim();
    if (!question || busy) return;
    setInput("");
    void sendMessage({ text: question });
  }

  const source = active ? (
    <Card className="h-full gap-3 rounded-none border-0 bg-transparent py-3 shadow-none">
      <CardHeader>
        <CardTitle className="font-serif text-2xl">Источник [{active.n}]</CardTitle>
        <CardDescription className="break-words">{active.documentTitle}</CardDescription>
        <div data-slot="card-action" className="col-start-2 row-span-2 row-start-1 self-start justify-self-end">
          <Button type="button" variant="ghost" size="sm" onClick={() => setActive(null)}>
            Закрыть
          </Button>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">
          {active.heading ? `${active.heading} · ` : ""}
          {active.page ? `стр. ${active.page}` : "страница не указана"}
          {active.flagged ? " · помечен при индексации" : ""}
        </p>
        <p className="whitespace-pre-wrap text-sm leading-6">{active.content}</p>
      </CardContent>
    </Card>
  ) : null;

  return (
    <div className="flex h-full min-h-0 flex-1">
      <section className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="shrink-0 border-b border-border px-4 py-3">
          <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-3">
            <div className="min-w-0">
              <h1 className="font-serif text-2xl tracking-tight">Чат</h1>
              <p className="line-clamp-2 text-sm text-muted-foreground">Спросите по загруженным документам. Ответ идёт потоком, «Стоп» прерывает генерацию.</p>
            </div>
            <div className="flex shrink-0 flex-col gap-1">
              <span className="text-sm text-muted-foreground">Провайдер</span>
              <Select value={provider} onValueChange={storeProvider}>
                <SelectTrigger aria-label="Провайдер" className="w-32">
                  <SelectValue placeholder="Авто" />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="auto">Авто</SelectItem>
                    {providers.map((item) => (
                      <SelectItem key={item.id} value={item.id} disabled={!item.configured}>
                        {item.label}
                        {item.configured ? "" : " (нет ключа)"}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>
          </div>
        </header>
        <div className="min-h-0 flex-1">
          <MessageScrollerProvider>
            <MessageScroller className="h-full">
              <MessageScrollerViewport>
                <MessageScrollerContent className={messages.length === 0 ? "mx-auto w-full max-w-3xl justify-center px-4 py-8" : "mx-auto w-full max-w-3xl px-4 py-6"}>
                  {messages.length === 0 ? (
                    <Empty>
                      <EmptyHeader>
                        <EmptyTitle className="font-serif text-3xl">Спросите по документам</EmptyTitle>
                        <EmptyDescription>Например: «До которого часа открыта запись?» или вопрос, которого в документах нет.</EmptyDescription>
                      </EmptyHeader>
                    </Empty>
                  ) : null}
                  {messages.map((message) => {
                    const citations = messageCitations(message);
                    const meta = message.metadata;
                    const text = messageText(message);
                    const mine = message.role === "user";
                    return (
                      <MessageScrollerItem key={message.id} messageId={message.id}>
                        <Message align={mine ? "end" : "start"}>
                          <MessageContent>
                            <MessageHeader>{mine ? "Вы" : "Ассистент"}</MessageHeader>
                            {text ? (
                              <Bubble align={mine ? "end" : "start"} variant={mine ? "muted" : "ghost"}>
                                <BubbleContent className="whitespace-pre-wrap leading-7">{text}</BubbleContent>
                              </Bubble>
                            ) : null}
                            {message.parts.map((part) => {
                              if (part.type !== "tool-create_lead") return null;
                              if (part.state === "approval-requested") {
                                return (
                                  <Alert key={part.toolCallId}>
                                    <AlertTitle>Отправить заявку?</AlertTitle>
                                    <AlertDescription>
                                      {part.input.name}, {part.input.contact}. {part.input.summary}
                                    </AlertDescription>
                                    <div className="col-start-2 flex gap-2">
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
                                  </Alert>
                                );
                              }
                              if (part.state === "output-available") {
                                return (
                                  <p key={part.toolCallId} className="text-sm text-muted-foreground">
                                    {part.output.webhookStatus === "sent" ? "Заявка отправлена." : "Заявка не ушла во внешнюю систему."}
                                  </p>
                                );
                              }
                              if (part.state === "output-denied") {
                                return (
                                  <p key={part.toolCallId} className="text-sm text-muted-foreground">
                                    Заявка не отправлена.
                                  </p>
                                );
                              }
                              return null;
                            })}
                            {citations.length > 0 ? (
                              <div className="flex flex-wrap gap-2">
                                {citations.map((citation) => (
                                  <Button
                                    key={citation.chunkId}
                                    type="button"
                                    size="sm"
                                    variant={active?.chunkId === citation.chunkId ? "default" : "outline"}
                                    className="max-w-full"
                                    onClick={() => setActive(citation)}
                                  >
                                    <span className="truncate">
                                      [{citation.n}] {citation.documentTitle}
                                    </span>
                                  </Button>
                                ))}
                              </div>
                            ) : null}
                            {message.role === "assistant" && meta ? (
                              <MessageFooter>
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
                              </MessageFooter>
                            ) : null}
                          </MessageContent>
                        </Message>
                      </MessageScrollerItem>
                    );
                  })}
                  {waitingForText ? (
                    <MessageScrollerItem>
                      <Marker role="status">
                        <MarkerContent className="shimmer">{status === "streaming" ? "Отвечаю…" : "Ищу в документах…"}</MarkerContent>
                      </Marker>
                    </MessageScrollerItem>
                  ) : null}
                </MessageScrollerContent>
              </MessageScrollerViewport>
              <MessageScrollerButton>
                <ArrowDownIcon />
                <span className="sr-only">К последнему сообщению</span>
              </MessageScrollerButton>
            </MessageScroller>
          </MessageScrollerProvider>
        </div>
        {active && !desktop ? (
          <div className="max-h-48 shrink-0 overflow-y-auto border-t border-border bg-card">{source}</div>
        ) : null}
        {error ? (
          <div className="mx-auto w-full max-w-3xl px-4 pb-2">
            <Alert variant="destructive">
              <AlertTitle>Не удалось получить ответ</AlertTitle>
              <AlertDescription>{error.message}</AlertDescription>
            </Alert>
          </div>
        ) : null}
        <div className="shrink-0 border-t border-border bg-background px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="mx-auto flex w-full max-w-3xl flex-col gap-2">
            {messages.length === 0 ? (
              <div className="flex flex-wrap gap-2">
                {suggestions.map((suggestion) => (
                  <Button key={suggestion} type="button" variant="outline" size="sm" onClick={() => ask(suggestion)}>
                    {suggestion}
                  </Button>
                ))}
              </div>
            ) : null}
            <form
              onSubmit={(event) => {
                event.preventDefault();
                ask(input);
              }}
            >
              <InputGroup>
                <InputGroupTextarea
                  value={input}
                  onChange={(event) => setInput(event.target.value)}
                  rows={2}
                  placeholder="Вопрос по документам"
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.shiftKey) {
                      event.preventDefault();
                      event.currentTarget.form?.requestSubmit();
                    }
                  }}
                />
                <InputGroupAddon align="block-end">
                  {busy ? (
                    <InputGroupButton type="button" variant="destructive" size="sm" onClick={() => stop()}>
                      Стоп
                    </InputGroupButton>
                  ) : (
                    <InputGroupButton type="submit" variant="default" size="sm">
                      Спросить
                    </InputGroupButton>
                  )}
                </InputGroupAddon>
              </InputGroup>
            </form>
          </div>
        </div>
      </section>
      {active && desktop ? <aside className="w-80 shrink-0 overflow-y-auto border-l border-border bg-card">{source}</aside> : null}
    </div>
  );
}
