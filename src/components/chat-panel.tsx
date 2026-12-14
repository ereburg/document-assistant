"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, lastAssistantMessageIsCompleteWithApprovalResponses } from "ai";
import { ArrowDownIcon, FileTextIcon } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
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
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@/components/ui/trace";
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

  function ask(text: string) {
    const question = text.trim();
    if (!question || busy) return;
    setInput("");
    void sendMessage({ text: question });
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
      <Card className="min-h-[70vh] gap-0 py-0">
        <CardHeader className="gap-3 border-b">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex flex-col gap-1">
              <h1 className="font-serif text-3xl tracking-tight">Чат</h1>
              <CardDescription>Спросите по загруженным документам. Ответ идёт потоком, «Стоп» прерывает генерацию.</CardDescription>
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-sm text-muted-foreground">Провайдер</span>
              <Select value={provider} onValueChange={storeProvider}>
                <SelectTrigger aria-label="Провайдер" className="min-w-40">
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
        </CardHeader>
        <CardContent className="flex min-h-0 flex-1 flex-col p-0">
          <MessageScrollerProvider>
            <MessageScroller className="min-h-[42vh]">
              <MessageScrollerViewport>
                <MessageScrollerContent>
                  {messages.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Например: «До которого часа открыта запись?» или вопрос, которого в документах нет.</p>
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
                              <Trace>
                                <TraceCollapsible defaultOpen>
                                  <TraceCollapsibleTrigger>
                                    <TraceLine>
                                      <TraceIcon>
                                        <FileTextIcon />
                                      </TraceIcon>
                                      <TraceTitle>Источники · {citations.length}</TraceTitle>
                                    </TraceLine>
                                  </TraceCollapsibleTrigger>
                                  <TraceCollapsibleContent>
                                    <Trace>
                                      {citations.map((citation) => (
                                        <button key={citation.chunkId} type="button" onClick={() => setActive(citation)}>
                                          <TraceLine>
                                            <TraceTitle>
                                              [{citation.n}] {citation.documentTitle}
                                            </TraceTitle>
                                          </TraceLine>
                                        </button>
                                      ))}
                                    </Trace>
                                  </TraceCollapsibleContent>
                                </TraceCollapsible>
                              </Trace>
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
          {error ? (
            <Alert variant="destructive" className="mx-5 mb-4">
              <AlertTitle>Не удалось получить ответ</AlertTitle>
              <AlertDescription>{error.message}</AlertDescription>
            </Alert>
          ) : null}
        </CardContent>
        <CardFooter className="flex-col items-stretch gap-2 border-t">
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
        </CardFooter>
      </Card>
      <Card className="h-fit lg:sticky lg:top-6">
        <CardHeader>
          <CardTitle className="font-serif text-2xl">{active ? `Источник [${active.n}]` : "Источник"}</CardTitle>
          <CardDescription>
            {active ? active.documentTitle : "Нажмите чип [1] под ответом, чтобы открыть фрагмент, документ и страницу."}
          </CardDescription>
        </CardHeader>
        {active ? (
          <>
            <CardContent className="flex flex-col gap-3">
              <p className="text-sm text-muted-foreground">
                {active.heading ? `${active.heading} · ` : ""}
                {active.page ? `стр. ${active.page}` : "страница не указана"}
                {active.flagged ? " · помечен при индексации" : ""}
              </p>
              <p className="whitespace-pre-wrap text-sm leading-6">{active.content}</p>
            </CardContent>
            <CardFooter>
              <Button type="button" variant="ghost" size="sm" onClick={() => setActive(null)}>
                Закрыть
              </Button>
            </CardFooter>
          </>
        ) : null}
      </Card>
    </div>
  );
}
