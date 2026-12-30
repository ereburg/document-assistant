"use client";

import { firstQuestion } from "@/shared/config/first-question";
import { Header } from "@/shared/ui/workspace";
import { Action, IconAction } from "@/shared/ui/button";
import { CloseIcon } from "@/shared/ui/icons";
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
  useDrafts,
  rememberConversation,
  type OpenChat,
  type SelectChat,
} from "@/widgets/workspace/ui/conversation";
import { Composer } from "@/widgets/conversation/ui/composer";
import {
  documentKeys,
  documentList,
  pending,
  readLibrarySpace,
  rememberLibrarySpace,
  type LibrarySpace,
} from "@/entities/document";
import { useResource } from "@/shared/lib/use-resource";
import { useDemo, useWorkspaceOwner } from "@/entities/session";
import { leaveWorkspace } from "@/features/session-exit";
import { DemoInfo } from "@/widgets/conversation/ui/demo-info";
import { demoTitle, DemoExamples, DemoIntro } from "@/widgets/conversation/ui/demo";
import { Welcome, Examples, type LibraryState } from "@/widgets/conversation/ui/welcome";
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
      <IconAction type="button" label="Скрыть предупреждение" onClick={() => show(false)}>
        <CloseIcon size={18} />
      </IconAction>
    </div>
  ) : null;
}
function usePersonalLibrary(enabled: boolean) {
  const { data, checked, error, refresh } = useResource(
    documentKeys.list,
    documentList,
    "Не удалось загрузить документы",
    ({ documents }) => documents.some((file) => !file.demo && pending(file)),
    enabled,
  );
  function state(): LibraryState | undefined {
    if (!enabled) return;
    if (error) return "unavailable";
    if (!checked || !data) return "loading";
    const files = data.documents.filter((file) => !file.demo);
    if (!files.length) return "empty";
    if (files.some((file) => file.status === "ready")) return;
    return files.some(pending) ? "processing" : "failed";
  }
  return { state: state(), retry: refresh };
}

function ChatSession({ chat, select }: { chat: OpenChat; select: SelectChat }) {
  const owner = useWorkspaceOwner();
  const drafts = useDrafts();
  const live = useRef(false);
  useLayoutEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  const demo = useDemo();
  const legacy = chat.messages.length > 0 && (!chat.space || chat.space === "legacy");
  const [space] = useState<LibrarySpace>(
    () =>
      (chat.space === "legacy" ? undefined : chat.space) ??
      chat.initialSpace ??
      chat.draft?.space ??
      readLibrarySpace() ??
      (demo ? "examples" : "personal"),
  );
  useLayoutEffect(() => {
    if (!legacy) rememberLibrarySpace(space);
  }, [space, legacy]);
  const pendingText = useRef(chat.draft?.text ?? "");
  const [hasDraft, setHasDraft] = useState(!!chat.draft?.text);
  const [saved, setSaved] = useState(chat.messages.length > 0);
  const draftKey = saved ? "chat:" + chat.id : "new:" + space;
  function switchLibrary(next: LibrarySpace) {
    const draft = drafts.get("new:" + next);
    select(null, { space: next, text: draft?.text ?? "", ids: draft?.ids ?? [] });
  }
  useEffect(() => {
    if (chat.initialFile || chat.draft) window.history.replaceState(null, "", "/chat");
  }, [chat.initialFile, chat.draft]);
  const [savedTitle, setTitle] = useState(chat.title);
  const [ids, setIds] = useState(
    chat.draft?.ids ??
      chat.messages.findLast((m) => m.role === "user")?.metadata?.documentIds ??
      (chat.initialFile ? [chat.initialFile] : []),
  );
  // Keep the text and explicit selection together, even across a trip to
  // the library. An empty field must not resurrect an earlier draft.
  function rememberDraft(text: string) {
    pendingText.current = text;
    setHasDraft(!!text.trim());
    if (text.trim()) drafts.set(draftKey, { text, ids, space });
    else drafts.delete(draftKey);
  }
  useLayoutEffect(() => {
    if (legacy) return;
    const text = pendingText.current;
    if (text.trim()) drafts.set(draftKey, { text, ids, space });
    else drafts.delete(draftKey);
  }, [draftKey, drafts, ids, legacy, space]);
  const tour = useTour();
  const profiles = useProfiles();
  const quota = profiles?.quota;
  const [notice, notify] = useState<Limit>();
  const [draft, setDraft] = useState({ text: chat.draft?.text, revision: 0 });
  const submitted = useRef("");
  const beforeSubmit = useRef(0);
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
  const [exampleFailed, setExampleFailed] = useState(false);
  const exampleRequest = useRef(false);
  function closeNotice() {
    notify(undefined);
    dismiss(limit);
    if (error && errorLimit(error.message)) clearError();
  }
  function local() {
    setProviderId("demo");
    closeNotice();
  }
  const demoStart = space === "examples" && !ids.length && !legacy;
  const [transport] = useState(
    () =>
      new DefaultChatTransport<ChatUIMessage>({
        api: "/api/chat",
        headers: owner ? { "x-workspace-owner": owner } : undefined,
        prepareSendMessagesRequest: ({ id, messages, body }) => {
          const request = makeTurn(id, messages, body?.example ? "demo" : readProviderId());
          if (request.turn.type === "question") request.turn.space = space;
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
        if (!live.current) return;
        const code = chatError(err.message).code;
        if (code === "unauthorized" || code === "workspace_changed") {
          drafts.clear();
          leaveWorkspace("/login?ended=1");
          return;
        }
        if (exampleRequest.current) {
          exampleRequest.current = false;
          if (code !== "chat_save_failed") setExampleFailed(true);
          return;
        }
        // No automatic resend. Preserve a new draft typed during a slow
        // request, and keep a streamed answer visible if saving failed.
        if (submitted.current && code !== "chat_save_failed") {
          if (!pendingText.current.trim()) {
            const text = submitted.current;
            rememberDraft(text);
            setDraft((current) => ({ text, revision: current.revision + 1 }));
          }
          // A disconnected stream can already contain an incomplete assistant
          // message. Its provisional id is not a valid parent for the retry.
          const end = beforeSubmit.current;
          setMessages((current) => current.slice(0, end));
        }
        if (code === "selection_unavailable") return;
        if (!isCloud(readProviderId()) || !quota || quota.platform === "unconfigured") return;
        const reason = errorLimit(err.message);
        if (!reason) return;
        notify(reason);
      },
      onFinish: ({ isError, isAbort }) => {
        if (!live.current) return;
        exampleRequest.current = false;
        submitted.current = "";
        refreshQuota();
        if (!isError && !isAbort) {
          if (!saved) drafts.delete(draftKey);
          setSaved(true);
          rememberConversation(chat.id);
        }
      },
      sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithApprovalResponses,
    });
  const title = savedTitle || (messages[0] ? messageText(messages[0]).slice(0, 120) : "");
  const firstAnswer = demoStart && title === firstQuestion && messages.length <= 2;
  const visibleNotice =
    notice ?? (!firstAnswer && limit !== dismissed && limit !== "pending" ? limit : undefined);
  const heading = title ? (demoStart ? demoTitle(title) : title) : "Новый диалог";
  const openExample = useCallback(() => {
    exampleRequest.current = true;
    submitted.current = firstQuestion;
    void sendMessage({ text: firstQuestion }, { body: { example: true } });
  }, [sendMessage]);

  useEffect(() => {
    if (!sessionStorage.getItem("da-first-example")) return;
    // The chat subscription cancels pending requests on unmount. Only the live
    // mount should consume the login action, even during a Strict Mode replay.
    let live = true;
    queueMicrotask(() => {
      if (!live || !sessionStorage.getItem("da-first-example")) return;
      sessionStorage.removeItem("da-first-example");
      if (
        demo &&
        demoStart &&
        !chat.messages.length &&
        !chat.draft &&
        !chat.initialFile &&
        location.pathname === "/chat"
      )
        openExample();
    });
    return () => {
      live = false;
    };
  }, [demo, demoStart, chat, openExample]);

  const [active, setActive] = useState<Selection | null>(null);
  const [previous, setPrevious] = useState<Selection | null>(null);
  const close = useCallback(() => {
    setPrevious(active);
    setActive(null);
  }, [active, setActive, setPrevious]);
  // The citation remains inert until the modal unmounts. After a viewport
  // change the browser may otherwise restore focus to a removed panel button.
  useLayoutEffect(() => {
    if (active || !previous?.trigger.isConnected) return;
    const { trigger, offset } = previous;
    trigger.focus({ preventScroll: true });
    const viewport = trigger.closest<HTMLElement>('[data-slot="message-scroller-viewport"]');
    if (!viewport || offset === undefined) return;
    const restore = () => {
      if (!trigger.isConnected || document.activeElement !== trigger) return;
      const rect = trigger.getBoundingClientRect();
      const bounds = viewport.getBoundingClientRect();
      const top = Math.max(0, Math.min(offset, bounds.height - rect.height));
      viewport.scrollTop += rect.top - bounds.top - top;
    };
    restore();
    const frame = requestAnimationFrame(restore);
    return () => cancelAnimationFrame(frame);
  }, [active, previous]);
  const failure = error ? chatError(error.message) : undefined;
  const personalStart = space === "personal" && !messages.length && !ids.length;
  const { state: libraryState, retry } = usePersonalLibrary(personalStart);
  const busy = status === "submitted" || status === "streaming";
  const last = messages.at(-1);
  const remaining = busy ? Infinity : remainingQuestionChars(messages);
  const waitingForText =
    busy && (last?.role === "user" || (last?.role === "assistant" && messageText(last).length === 0));

  function ask(text: string) {
    const question = text.trim();
    if (!question || busy || libraryState || question.length > remaining) return false;
    const restriction = isCloud(readProviderId()) ? quotaLimit(quota) : undefined;
    if (restriction) {
      notify(restriction);
      return false;
    }
    dismiss(undefined);
    setExampleFailed(false);
    submitted.current = question;
    beforeSubmit.current = messages.length;
    void sendMessage({ text: question }, { body: { ids } });
    return true;
  }

  return (
    <Workspace
      space={legacy ? "legacy" : space}
      switchLibrary={switchLibrary}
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
      <section
        data-first-answer={firstAnswer || undefined}
        data-demo={demo}
        className="flex min-h-0 min-w-0 flex-1 flex-col"
      >
        <Header
          className={
            demo
              ? "chat-bar max-lg:hidden! group-data-keyboard/shell:hidden!"
              : "chat-bar group-data-keyboard/shell:hidden!"
          }
        >
          <span className="hidden items-center gap-2 text-muted-foreground sm:flex">
            Диалоги <ChevronRight size={14} />
          </span>
          <h1 className="min-w-0 truncate text-sm font-semibold tracking-normal">{heading}</h1>
          <div className="ml-auto flex items-center shrink-0">
            {demo && <DemoInfo startTour={() => tour.go(1)} />}
            {(active || previous) && (
              <IconAction
                className="p-2 text-muted-foreground"
                label={active ? "Скрыть панель" : "Показать панель"}
                onClick={active ? close : () => setActive(previous)}
              >
                <PanelRight size={18} />
              </IconAction>
            )}
          </div>
        </Header>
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
            <div className="mt-auto pt-3 pb-4 sm:pb-7">
              {demoStart ? <DemoIntro /> : <Welcome scoped={!!ids.length} state={libraryState} />}
            </div>
          ) : (
            <div className="min-h-0 flex-1">
              <MessageScrollerProvider
                defaultScrollPosition={firstAnswer ? "start" : "end"}
                autoScroll={!firstAnswer}
              >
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
                            approve={legacy ? undefined : addToolApprovalResponse}
                            ask={
                              !legacy && message === last && !busy && !message.metadata?.aborted
                                ? ask
                                : undefined
                            }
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
              <Alert tone="error">
                <AlertTitle>
                  {failure.code === "chat_save_failed" ? "Ответ не сохранён" : "Не удалось получить ответ"}
                </AlertTitle>
                <AlertDescription>
                  {failure.code
                    ? failure.message
                    : "Соединение прервалось. Проверьте историю перед повторной отправкой."}
                  {exampleFailed && !hasDraft ? (
                    <Action
                      className="underline"
                      onClick={() => {
                        sessionStorage.setItem("da-first-example", "1");
                        select(null);
                      }}
                    >
                      Повторить пример
                    </Action>
                  ) : failure.code === "selection_unavailable" ||
                    (!saved && failure.code !== "chat_save_failed" && failure.code !== "conflict") ? null : (
                    <Action className="underline" onClick={() => select(chat.id)}>
                      Восстановить сохранённый диалог
                    </Action>
                  )}
                </AlertDescription>
              </Alert>
            </div>
          ) : null}
          {legacy ? (
            <div className="chat-width mx-auto p-4 text-sm">
              <p>
                Диалог создан до разделения библиотеки. Источники сохранены. Для нового вопроса выберите
                раздел.
              </p>
              <div className="mt-2 flex flex-wrap gap-3">
                <Action className="font-semibold text-primary" onClick={() => switchLibrary("personal")}>
                  Мои документы
                </Action>
                <Action className="font-semibold text-primary" onClick={() => switchLibrary("examples")}>
                  Примеры
                </Action>
              </div>
            </div>
          ) : (
            <Composer
              libraryState={libraryState}
              retryLibrary={retry}
              space={space}
              switchLibrary={switchLibrary}
              onDraft={rememberDraft}
              key={draft.revision}
              profiles={profiles}
              warning={
                quota?.remaining === 1 && !quota.pending && isCloud(provider) && !limit && <LastQuestion />
              }
              initialText={draft.text}
              remaining={remaining}
              continueChat={(text) => {
                drafts.delete(draftKey);
                select(null, { text, ids, space });
              }}
              ids={ids}
              change={(next) => {
                setIds(next);
                if (failure?.code === "selection_unavailable") clearError();
              }}
              ask={ask}
              busy={busy}
              stop={stop}
            />
          )}
          {demoStart && messages.length > 0 && !busy && (
            <div className="flex justify-center gap-2 pb-1 group-data-keyboard/shell:hidden!">
              <Action
                type="button"
                className="min-h-11 px-2 text-sm text-muted-foreground hover:text-primary"
                onClick={() => select(null)}
              >
                Другие примеры
              </Action>
              <Action
                className="min-h-11 px-2 text-sm font-semibold text-primary hover:underline"
                onClick={() => switchLibrary("personal")}
              >
                К своим документам
              </Action>
            </div>
          )}
          {!messages.length && (
            <div
              className={
                demoStart
                  ? "chat-width mx-auto w-full group-data-keyboard/shell:hidden!"
                  : "mb-auto pb-5 sm:pb-[10dvh]"
              }
            >
              {demoStart ? (
                <DemoExamples ask={ask} remaining={remaining} />
              ) : !libraryState ? (
                <Examples scoped={!!ids.length} ask={ask} />
              ) : null}
            </div>
          )}
        </div>
      </section>
      <Tour
        {...tour}
        cloud={!!quota && quota.platform !== "unconfigured"}
        example={demoStart && !messages.length && !hasDraft ? openExample : undefined}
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
