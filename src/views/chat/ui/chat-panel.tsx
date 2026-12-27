"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, lastAssistantMessageIsCompleteWithApprovalResponses } from "ai";
import { ArrowDownIcon, ChevronRight, PanelRight } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/shared/ui/context/alert";
import { ChatMessage, messageText } from "@/widgets/conversation/ui/chat-message";
import { makeTurn, remainingQuestionChars } from "@/entities/chat-message";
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
import { readProviderId } from "@/features/select-model";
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
  const { messages, sendMessage, stop, status, error, addToolApprovalResponse } = useChat<ChatUIMessage>({
    id: chat.id,
    messages: chat.messages,
    throttle: 60,
    transport,
    onFinish: ({ isError }) => {
      if (!isError) rememberConversation(chat.id);
    },
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithApprovalResponses,
  });
  const [active, setActive] = useState<Selection | null>(null);
  const [previous, setPrevious] = useState<Selection | null>(null);
  const close = useCallback(() => {
    setPrevious(active);
    setActive(null);
  }, [active]);
  // The citation remains inert until the modal unmounts. After a viewport
  // change the browser may otherwise restore focus to a removed panel button.
  useLayoutEffect(() => {
    if (!active && previous?.trigger.isConnected) previous.trigger.focus({ preventScroll: true });
  }, [active, previous]);
  const busy = status === "submitted" || status === "streaming";
  const last = messages.at(-1);
  const remaining = busy ? Infinity : remainingQuestionChars(messages);
  const waitingForText =
    busy && (last?.role === "user" || (last?.role === "assistant" && messageText(last).length === 0));

  function ask(text: string) {
    const question = text.trim();
    if (!question || busy) return;
    if (question.length > remaining) return;
    if (!title) setTitle(question.slice(0, 120));
    void sendMessage({ text: question }, { body: { ids } });
  }

  return (
    <Workspace
      reading={!!active && demo}
      mobileTitle={
        demo ? (
          <>
            <h1 className="min-w-0 flex-1 truncate px-1 text-[13px] font-bold">{heading}</h1>
            <DemoInfo />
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
            {demo && <DemoInfo />}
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
          {error ? (
            <div className="mx-auto w-full max-w-3xl px-4 pb-2">
              <Alert variant="destructive">
                <AlertTitle>
                  {error.message.startsWith("Не удалось сохранить диалог")
                    ? "Ответ не сохранён"
                    : "Не удалось получить ответ"}
                </AlertTitle>
                <AlertDescription>
                  {error.message}
                  <button className="underline" onClick={() => select(chat.id)}>
                    Восстановить сохранённый диалог
                  </button>
                </AlertDescription>
              </Alert>
            </div>
          ) : null}
          <Composer
            initialText={chat.draft?.text}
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
      {active && (
        <SourcePanel key={active.messageId + active.source.chunkId} selection={active} close={close} />
      )}
    </Workspace>
  );
}
