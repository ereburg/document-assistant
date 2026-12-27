"use client";

import { makeTurn } from "@/entities/chat-message/model/request";
import { useChat } from "@ai-sdk/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { DefaultChatTransport, lastAssistantMessageIsCompleteWithApprovalResponses } from "ai";
import { FileText, Calendar, Clock, Phone, Wallet } from "lucide-react";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { chatKeys, fetchChat } from "@/entities/chat";
import type { ChatUIMessage } from "@/entities/chat-message/model/types";
import { useDocumentsQuery } from "@/entities/document";
import type { CitationSource } from "@/entities/source/model/types";
import { usageKeys } from "@/entities/usage";
import { humanizeMessage } from "@/shared/api/errors";
import { routes } from "@/shared/config/routes";
import { Button } from "@/shared/ui/button";
import { Sheet, SheetContent } from "@/shared/ui/sheet";
import { LlmSettingsButton } from "@/features/llm-settings";
import { ModelPicker, readDocumentScope, readProviderId } from "@/features/select-model";
import { NewChatButton } from "@/features/new-chat";
import { UploadBusy, useUploadDocument } from "@/features/upload-document";
import { ChatComposer } from "@/widgets/chat-composer";
import { ChatThread } from "@/widgets/chat-thread";
import { SourceViewer } from "@/widgets/source-viewer";
import { recallChat, rememberChat } from "../model/chat-cache";

const suggestions = [
  { label: "До которого часа открыта запись?", icon: Clock },
  { label: "Какой телефон у регистратуры?", icon: Phone },
  { label: "Сколько стоит первичный приём?", icon: Wallet },
  { label: "Можно ли прийти с ребёнком?", icon: Calendar },
];

function textOf(message: ChatUIMessage) {
  return message.parts
    .filter((part) => part.type === "text")
    .map((part) => part.text)
    .join("");
}

export function ChatScreen() {
  const params = useParams<{ chatId?: string }>();
  const routeId = typeof params.chatId === "string" ? params.chatId : null;
  const [draftId, setDraftId] = useState(() => crypto.randomUUID());
  const router = useRouter();
  const cached = routeId ? recallChat(routeId) : undefined;
  const chatQuery = useQuery({
    queryKey: chatKeys.detail(routeId ?? "draft"),
    queryFn: async () => {
      if (!routeId) return [] as ChatUIMessage[];
      const body = await fetchChat(routeId);
      return body.messages as ChatUIMessage[];
    },
    enabled: Boolean(routeId) && !cached,
    initialData: routeId ? cached : [],
  });
  const remote = !routeId ? [] : (cached ?? chatQuery.data ?? null);
  const loadError =
    chatQuery.error instanceof Error
      ? chatQuery.error.message
      : chatQuery.error
        ? "Не удалось открыть чат"
        : null;

  useEffect(() => {
    function reset() {
      setDraftId(crypto.randomUUID());
    }
    window.addEventListener("da-new-chat", reset);
    return () => window.removeEventListener("da-new-chat", reset);
  }, []);

  const id = routeId ?? draftId;
  if (loadError) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
        <p className="text-lg font-medium">Чат не открылся</p>
        <p className="max-w-sm text-sm text-muted-foreground">{loadError}</p>
        <Button type="button" onClick={() => router.push(routes.chat)}>
          Новый чат
        </Button>
      </div>
    );
  }
  if (remote === null) {
    return <div className="flex-1 animate-pulse bg-muted/40" aria-label="Загружаю чат" />;
  }
  return <ChatSession key={id} id={id} initial={remote} persisted={Boolean(routeId)} />;
}

function useNarrow() {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const media = window.matchMedia("(max-width: 1023px)");
    const apply = () => setNarrow(media.matches);
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, []);
  return narrow;
}

function ChatSession({
  id,
  initial,
  persisted,
}: {
  id: string;
  initial: ChatUIMessage[];
  persisted: boolean;
}) {
  const router = useRouter();
  const mobile = useNarrow();
  const queryClient = useQueryClient();
  const documentsQuery = useDocumentsQuery();
  const upload = useUploadDocument();
  const [input, setInput] = useState("");
  const documents = documentsQuery.data ?? [];
  const [notice, setNotice] = useState<string | null>(null);
  const [active, setActive] = useState<CitationSource | null>(null);
  const [activeList, setActiveList] = useState<CitationSource[]>([]);
  const wasBusy = useRef(false);
  const transport = useMemo(
    () =>
      new DefaultChatTransport<ChatUIMessage>({
        api: "/api/chat",
        prepareSendMessagesRequest: ({ id, messages }) => {
          const turn = makeTurn(id, messages, readProviderId());
          const scope = readDocumentScope();
          if (turn.turn.type === "question" && scope !== "all") turn.turn.documentIds = [scope];
          return { body: turn };
        },
      }),
    [],
  );
  const chat = useChat<ChatUIMessage>({
    id,
    messages: initial,
    transport,
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithApprovalResponses,
  });

  useEffect(() => {
    rememberChat(id, chat.messages);
  }, [chat.messages, id]);

  useEffect(() => {
    if (!persisted && chat.messages.length > 0 && chat.status === "ready") {
      router.replace(routes.chatSession(id));
    }
  }, [chat.messages.length, chat.status, id, persisted, router]);

  useEffect(() => {
    const busy = chat.status === "submitted" || chat.status === "streaming";
    if (wasBusy.current && chat.status === "ready") {
      void queryClient.invalidateQueries({ queryKey: usageKeys.all });
      void queryClient.invalidateQueries({ queryKey: chatKeys.all });
    }
    wasBusy.current = busy;
  }, [chat.status, queryClient]);

  const readyDocs = documents.filter((document) => document.status === "ready");
  const fragments = readyDocs.reduce((sum, document) => sum + document.chunkCount, 0);
  const busy = chat.status === "submitted" || chat.status === "streaming";
  const title =
    textOf(chat.messages.find((message) => message.role === "user") ?? { id: "", role: "user", parts: [] }) ||
    "Новый чат";
  const lastAnswer = [...chat.messages].reverse().find((message) => message.role === "assistant");
  const answerText = lastAnswer ? textOf(lastAnswer) : "";
  const errorText = chat.error
    ? humanizeMessage(chat.error.message, "Не удалось получить ответ. Модель недоступна.")
    : null;
  const activeIndex = active ? activeList.findIndex((source) => source.chunkId === active.chunkId) : -1;

  function ask(text: string) {
    const question = text.trim();
    if (!question || busy) return;
    setInput("");
    setNotice(null);
    void chat.sendMessage({ text: question });
  }

  function openSource(source: CitationSource, list: CitationSource[]) {
    setActive(source);
    setActiveList(list);
  }

  const viewer =
    active && activeIndex >= 0 ? (
      <SourceViewer
        source={active}
        index={activeIndex}
        total={activeList.length}
        answer={answerText}
        relevance={active.score / Math.max(...activeList.map((item) => item.score), 0.0001)}
        onPrev={() => {
          const next = activeList[activeIndex - 1];
          if (next) setActive(next);
        }}
        onNext={() => {
          const next = activeList[activeIndex + 1];
          if (next) setActive(next);
        }}
        onClose={() => setActive(null)}
      />
    ) : null;

  const composer = (
    <ChatComposer
      value={input}
      onChange={setInput}
      busy={busy}
      documents={documents}
      onSubmit={() => ask(input)}
      onStop={() => chat.stop()}
      uploading={upload.busy}
      onAttach={(file) => {
        if (upload.busy) return;
        setNotice(null);
        void upload
          .uploadFile(file)
          .then((result) => {
            if (result) setNotice("Файл принят и ставится в очередь.");
          })
          .catch((error: unknown) =>
            setNotice(error instanceof Error ? error.message : "Не удалось загрузить файл"),
          );
      }}
    />
  );

  return (
    <div className="flex min-h-0 min-w-0 flex-1 overflow-x-hidden">
      <section className="flex min-h-0 min-w-0 flex-1 flex-col overflow-x-hidden" aria-label="Диалог">
        <header className="flex h-14 min-w-0 shrink-0 items-center gap-1 border-b border-border px-3 md:gap-2 md:px-4">
          <h1 className="min-w-0 flex-1 truncate text-sm font-medium">
            {chat.messages.length === 0 ? "Новый чат" : title}
          </h1>
          <ModelPicker />
          <LlmSettingsButton />
          <NewChatButton variant="header" onClick={() => window.dispatchEvent(new Event("da-new-chat"))} />
        </header>
        {chat.messages.length === 0 ? (
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-4 pb-16">
            <div className="mb-4 flex size-12 items-center justify-center rounded-2xl bg-brand-soft text-brand-soft-foreground">
              <FileText className="size-5" />
            </div>
            <h2 className="text-center text-[30px] leading-9 font-semibold tracking-[-0.02em] md:text-[30px]">
              Спросите по вашим документам
            </h2>
            <p className="mt-2 max-w-md text-center text-sm text-muted-foreground">
              Ответ со ссылками на фрагменты, по которым его можно проверить.
            </p>
            <div className="mt-6 w-full max-w-3xl">
              {upload.busy ? <UploadBusy className="mb-2" showProgress /> : null}
              {composer}
            </div>
            <div className="mt-4 flex w-full max-w-3xl flex-col gap-2 sm:flex-row sm:flex-wrap sm:justify-center">
              {suggestions.map((suggestion) => {
                const Icon = suggestion.icon;
                return (
                  <button
                    key={suggestion.label}
                    type="button"
                    className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-2 text-sm transition-colors duration-150 hover:bg-accent"
                    onClick={() => ask(suggestion.label)}
                  >
                    <Icon className="size-4 text-muted-foreground" />
                    {suggestion.label}
                  </button>
                );
              })}
            </div>
            <p className="mt-4 text-xs text-muted-foreground">
              Поиск по {readyDocs.length} {readyDocs.length === 1 ? "документу" : "документам"} · {fragments}{" "}
              фрагментов
            </p>
            {notice ? <p className="mt-3 text-sm text-muted-foreground">{notice}</p> : null}
          </div>
        ) : (
          <>
            <div className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto">
              <ChatThread
                messages={chat.messages}
                status={chat.status}
                error={errorText}
                active={active}
                onOpenSource={openSource}
                onRetry={() => void chat.regenerate()}
                addToolApprovalResponse={chat.addToolApprovalResponse}
              />
            </div>
            <div className="min-w-0 shrink-0 bg-gradient-to-t from-background via-background to-transparent px-4 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:px-6">
              <div className="mx-auto w-full min-w-0 max-w-3xl">
                {upload.busy ? <UploadBusy className="mb-2" showProgress /> : null}
                {notice ? <p className="mb-2 text-sm text-muted-foreground">{notice}</p> : null}
                {composer}
              </div>
            </div>
          </>
        )}
      </section>
      {viewer && !mobile ? (
        <aside className="hidden w-[400px] shrink-0 border-l border-border bg-background lg:block">
          {viewer}
        </aside>
      ) : null}
      <Sheet open={Boolean(viewer && mobile)} onOpenChange={(open) => !open && setActive(null)}>
        <SheetContent side="bottom" className="h-[78dvh] rounded-t-2xl p-0" aria-label="Источник">
          {viewer}
        </SheetContent>
      </Sheet>
    </div>
  );
}
