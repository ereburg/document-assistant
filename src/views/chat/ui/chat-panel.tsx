"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, lastAssistantMessageIsCompleteWithApprovalResponses } from "ai";
import { ArrowDownIcon, ChevronRight, PanelRight } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/shared/ui/context/alert";
import { ChatMessage, messageText } from "@/widgets/conversation/ui/chat-message";
import { chatError, makeTurn, remainingQuestionChars } from "@/entities/chat-message";
import { Workspace } from "@/widgets/workspace/ui/workspace";
import { Mark } from "@/shared/ui/context/brand";
import {
  ConversationLoader,
  rememberConversation,
  type OpenChat,
  type SelectChat,
} from "@/widgets/workspace/ui/conversation";
import { Composer } from "@/widgets/conversation/ui/composer";
import { useDemo } from "@/entities/session";
import { demoTitle, DemoInfo, DemoExamples, DemoIntro } from "@/widgets/conversation/ui/demo";
import { Welcome, Examples } from "@/widgets/conversation/ui/welcome";
import { Tour, useTour } from "@/widgets/conversation/ui/tour";
import { LimitDialog } from "@/widgets/conversation/ui/quota";
import {
  useProfiles,
  quotaLimit,
  isCloud,
  refreshQuota,
  type Limit,
} from "@/widgets/conversation/model/quota";
import { readProviderId, setProviderId, useProviderId } from "@/features/select-model";
import { SourcePanel, type Selection } from "@/widgets/conversation/ui/source-panel";
import { Marker, MarkerContent } from "@/shared/ui/context/marker";
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "@/shared/ui/context/message-scroller";
import type { ChatUIMessage } from "@/entities/chat-message";

export function ChatPanel() {
  return (
    <ConversationLoader>
      {(chat, select) => <ChatSession key={chat.id} chat={chat} select={select} />}
    </ConversationLoader>
  );
}

function errorLimit(message: string): Limit | undefined {
  try {
    const code = JSON.parse(message).error?.code;
    if (["provider_unavailable", "invalid_key", "request_failed"].includes(code)) return "offline";
    if (code === "question_limit") return "personal";
    if (code === "questions_pending") return "pending";
    if (code === "platform_daily_limit") return "daily";
    if (code === "platform_minute_limit") return "minute";
  } catch {
    if (
      /модель временно недоступна|запросов к модели|не удалось получить ответ|ключ не принят/i.test(message)
    )
      return "offline";
  }
}
function LastQuestion() {
  const [visible, show] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => show(false), 5500);
    return () => clearTimeout(timer);
  }, []);
  return visible ? (
    <div className="quota-warning" role="status">
      Остался один вопрос к ИИ
      <button type="button" aria-label="Скрыть предупреждение" onClick={() => show(false)}>
        ×
      </button>
    </div>
  ) : null;
}
function ChatSession({ chat, select }: { chat: OpenChat; select: SelectChat }) {
  useEffect(() => {
    if (chat.initialFile || chat.draft) window.history.replaceState(null, "", "/chat");
  }, [chat.initialFile, chat.draft]);
  const [title, setTitle] = useState(chat.title);
  const [ids, setIds] = useState(
    chat.draft?.ids ??
      chat.messages.findLast((m) => m.role === "user")?.metadata?.documentIds ??
      (chat.initialFile ? [chat.initialFile] : []),
  );
  const demo = useDemo();
  const tour = useTour(demo);
  const profiles = useProfiles();
  const quota = profiles?.quota;
  const [notice, notify] = useState<Limit>();
  const [draft, setDraft] = useState({ text: chat.draft?.text, revision: 0 });
  const submitted = useRef("");
  const provider = useProviderId();
  useEffect(() => {
    if (
      profiles &&
      provider !== "auto" &&
      !profiles.providers.some((p) => p.id === provider && p.configured)
    ) {
      setProviderId("demo");
    }
  }, [provider, profiles]);
  const limit = isCloud(provider) ? quotaLimit(quota) : undefined;
  const [dismissed, dismiss] = useState<Limit>();
  const visibleNotice = notice ?? (limit !== dismissed && limit !== "pending" ? limit : undefined);
  function closeNotice() {
    notify(undefined);
    dismiss(limit);
    if (error && errorLimit(error.message)) clearError();
  }
  function local() {
    setProviderId("demo");
    closeNotice();
  }
  const demoStart = demo && !ids.length;
  const heading = title ? (demoStart ? demoTitle(title) : title) : "Новый диалог";
  const [transport] = useState(
    () =>
      new DefaultChatTransport<ChatUIMessage>({
        api: "/api/chat",
        prepareSendMessagesRequest: ({ id, messages, body }) => {
          const request = makeTurn(id, messages, readProviderId());
          if (request.turn.type === "question" && Array.isArray(body?.ids) && body.ids.length) {
            request.turn.documentIds = body.ids;
          }
          return { body: request };
        },
      }),
  );
  const { messages, setMessages, clearError, sendMessage, stop, status, error, addToolApprovalResponse } =
    useChat<ChatUIMessage>({
      id: chat.id,
      messages: chat.messages,
      throttle: 60,
      transport,
      onError: (err) => {
        if (!isCloud(readProviderId()) || !quota || quota.platform === "unconfigured") return;
        const reason = errorLimit(err.message);
        if (!reason) return;
        notify(reason);
        if (err.message.startsWith("{")) {
          // A pre-stream rejection did not add the last turn to server history.
          const text = submitted.current;
          setDraft((current) => ({ text, revision: current.revision + 1 }));
          setMessages((current) => (current.at(-1)?.role === "user" ? current.slice(0, -1) : current));
        }
      },
      onFinish: ({ isError }) => {
        refreshQuota();
        if (!isError) rememberConversation(chat.id);
      },
      sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithApprovalResponses,
    });
  const [active, setActive] = useState<Selection | null>(null);
  const [previous, setPrevious] = useState<Selection | null>(null);
  const close = useCallback(() => {
    setPrevious(active);
    setActive(null);
  }, [active, setActive, setPrevious]);
  // The citation remains inert until the modal unmounts. After a viewport
  // change the browser may otherwise restore focus to a removed panel button.
  useLayoutEffect(() => {
    if (!active && previous?.trigger.isConnected) previous.trigger.focus({ preventScroll: true });
  }, [active, previous]);
  const failure = error ? chatError(error.message) : undefined;
  const busy = status === "submitted" || status === "streaming";
  const last = messages.at(-1);
  const remaining = busy ? Infinity : remainingQuestionChars(messages);
  const waitingForText =
    busy && (last?.role === "user" || (last?.role === "assistant" && messageText(last).length === 0));

  function ask(text: string) {
    const question = text.trim();
    if (!question || busy || question.length > remaining) return false;
    const restriction = isCloud(readProviderId()) ? quotaLimit(quota) : undefined;
    if (restriction) {
      notify(restriction);
      return false;
    }
    dismiss(undefined);
    if (!title) setTitle(question.slice(0, 120));
    submitted.current = question;
    void sendMessage({ text: question }, { body: { ids } });
    return true;
  }

  return (
    <Workspace
      reading={!!active && demo}
      mobileTitle={
        demo ? (
          <>
            <h1 className="min-w-0 flex-1 truncate px-1 text-[13px] font-bold">{heading}</h1>
            <DemoInfo startTour={() => tour.go(1)} />
          </>
        ) : undefined
      }
      renamed={setTitle}
      current={chat.id}
      busy={busy}
      select={select}
    >
      <section data-demo={demo} className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header
          className={
            demo
              ? "chat-bar max-lg:hidden! group-data-keyboard/shell:hidden"
              : "chat-bar group-data-keyboard/shell:hidden"
          }
        >
          <span className="hidden items-center gap-2 text-muted-foreground sm:flex">
            Диалоги <ChevronRight size={14} />
          </span>
          <h1 className="min-w-0 truncate text-sm font-semibold tracking-normal">{heading}</h1>
          <div className="ml-auto flex items-center shrink-0">
            {demo && <DemoInfo startTour={() => tour.go(1)} />}
            {(active || previous) && (
              <button
                className="p-2 text-muted-foreground"
                aria-label={active ? "Скрыть панель" : "Показать панель"}
                onClick={active ? close : () => setActive(previous)}
              >
                <PanelRight size={18} />
              </button>
            )}
          </div>
        </header>
        <div
          className={
            messages.length
              ? "flex min-h-0 flex-1 flex-col"
              : demoStart
                ? "welcome demo-start flex min-h-0 flex-1 flex-col overflow-y-auto"
                : "welcome flex min-h-0 flex-1 flex-col overflow-y-auto"
          }
        >
          {!messages.length ? (
            <div className="mt-auto pt-3 pb-4 sm:pb-7">{demoStart ? <DemoIntro /> : <Welcome />}</div>
          ) : (
            <div className="min-h-0 flex-1">
              <MessageScrollerProvider>
                <MessageScroller className="h-full">
                  <MessageScrollerViewport>
                    <MessageScrollerContent className="chat-width mx-auto w-full py-6 sm:py-12">
                      {messages.map((message) => (
                        <MessageScrollerItem key={message.id} messageId={message.id}>
                          <ChatMessage
                            message={message}
                            demo={demoStart}
                            active={active}
                            open={setActive}
                            approve={addToolApprovalResponse}
                            ask={message === last && !busy && !message.metadata?.aborted ? ask : undefined}
                            remaining={message === last ? remaining : undefined}
                            question={
                              message === last && messages.length > 1
                                ? messageText(messages[messages.length - 2])
                                : undefined
                            }
                          />
                        </MessageScrollerItem>
                      ))}
                      {waitingForText ? (
                        <MessageScrollerItem>
                          <Marker role="status">
                            <Mark busy />
                            <MarkerContent className="shimmer">
                              {status === "streaming" ? "Отвечаю…" : "Ищу в документах…"}
                            </MarkerContent>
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
          )}
          {failure && !notice ? (
            <div className="mx-auto w-full max-w-3xl px-4 pb-2">
              <Alert variant="destructive">
                <AlertTitle>
                  {failure.code === "chat_save_failed" ? "Ответ не сохранён" : "Не удалось получить ответ"}
                </AlertTitle>
                <AlertDescription>
                  {failure.message}
                  <button className="underline" onClick={() => select(chat.id)}>
                    Восстановить сохранённый диалог
                  </button>
                </AlertDescription>
              </Alert>
            </div>
          ) : null}
          <Composer
            key={draft.revision}
            profiles={profiles}
            warning={
              quota?.remaining === 1 && !quota.pending && isCloud(provider) && !limit && <LastQuestion />
            }
            initialText={draft.text}
            remaining={remaining}
            continueChat={(text) => select(null, { text, ids })}
            ids={ids}
            change={setIds}
            ask={ask}
            busy={busy}
            stop={stop}
          />
          {demoStart && messages.length > 0 && !busy && (
            <button
              type="button"
              className="mx-auto mb-2 px-4 py-2 text-xs text-muted-foreground hover:text-primary"
              onClick={() => select(null)}
            >
              Другие примеры
            </button>
          )}
          {!messages.length && (
            <div
              className={
                demoStart
                  ? "chat-width mx-auto w-full group-data-keyboard/shell:hidden"
                  : "mb-auto pb-5 sm:pb-[10dvh]"
              }
            >
              {demoStart ? (
                <DemoExamples ask={ask} remaining={remaining} />
              ) : (
                <Examples scoped={!!ids.length} ask={ask} />
              )}
            </div>
          )}
        </div>
      </section>
      <Tour
        {...tour}
        cloud={!!quota && quota.platform !== "unconfigured"}
        example={
          demoStart && !messages.length
            ? () => {
                local();
                ask("Где получить результаты анализов?");
              }
            : undefined
        }
      />
      {quota && (
        <LimitDialog
          quota={quota}
          reason={tour.step < 0 ? visibleNotice : undefined}
          onClose={closeNotice}
          onDemo={local}
        />
      )}
      {active && (
        <SourcePanel key={active.messageId + active.source.chunkId} selection={active} close={close} />
      )}
    </Workspace>
  );
}
