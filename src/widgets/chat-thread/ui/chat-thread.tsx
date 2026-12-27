"use client";

import { Check, Copy, FileText, RefreshCw, ThumbsDown, ThumbsUp } from "lucide-react";
import { useState } from "react";
import { Streamdown } from "streamdown";
import { citedSources } from "@/entities/chat-message/model/citations";
import { NO_ANSWER } from "@/entities/chat-message/model/no-answer";
import type { ChatUIMessage } from "@/entities/chat-message/model/types";
import type { CitationSource } from "@/entities/source/model/types";
import { formatRub } from "@/entities/usage/lib/format-rub";
import { LeadApprovalCard } from "@/features/approve-lead";
import { Appear } from "@/shared/ui/appear";
import { Button } from "@/shared/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/shared/ui/collapsible";
import { cn } from "@/shared/lib/cn";
import { citationMarkdown } from "../lib/markdown-citations";

function previewOf(source: CitationSource) {
  let text = source.content.replace(/\s+/g, " ").trim();
  if (source.heading && text.startsWith(source.heading)) text = text.slice(source.heading.length).trim();
  return text.slice(0, 90);
}

function textOf(message: ChatUIMessage) {
  return message.parts
    .filter((part) => part.type === "text")
    .map((part) => part.text)
    .join("");
}

function citationsOf(message: ChatUIMessage): CitationSource[] {
  const part = message.parts.find((item) => item.type === "data-citations");
  return part?.type === "data-citations" ? part.data : [];
}

function AnswerBody({
  text,
  streaming,
  activeId,
  found,
  onOpen,
}: {
  text: string;
  streaming: boolean;
  activeId: string | null;
  found: CitationSource[];
  onOpen: (source: CitationSource) => void;
}) {
  return (
    <div
      className={cn(
        "answer-md min-w-0 max-w-full text-base leading-[26px] break-words text-foreground [&_p]:my-0 [&_p]:inline",
        streaming && "stream-caret",
      )}
    >
      <Streamdown
        components={{
          a: ({ href, children }) => {
            const n =
              typeof href === "string" && href.startsWith("#cite-")
                ? Number(href.slice("#cite-".length))
                : Number.NaN;
            if (!Number.isFinite(n)) {
              return (
                <a href={href} className="break-all underline underline-offset-2">
                  {children}
                </a>
              );
            }
            const source = found.find((item) => item.n === n);
            return (
              <button
                type="button"
                className="cite-mark"
                data-open={activeId === source?.chunkId}
                aria-label={`Цитата ${n}`}
                onClick={() => source && onOpen(source)}
              >
                {n}
              </button>
            );
          },
        }}
      >
        {citationMarkdown(text)}
      </Streamdown>
    </div>
  );
}

export function ChatThread({
  messages,
  status,
  error,
  active,
  onOpenSource,
  onRetry,
  addToolApprovalResponse,
}: {
  messages: ChatUIMessage[];
  status: string;
  error: string | null;
  active: CitationSource | null;
  onOpenSource: (source: CitationSource, list: CitationSource[]) => void;
  onRetry: () => void;
  addToolApprovalResponse: (response: { id: string; approved: boolean; reason?: string }) => void;
}) {
  const busy = status === "submitted" || status === "streaming";
  return (
    <div className="mx-auto flex w-full min-w-0 max-w-3xl flex-col gap-7 overflow-x-hidden px-4 py-6 md:px-6">
      {messages.map((message, index) => {
        const text = textOf(message);
        const found = citationsOf(message);
        const shown = citedSources(text, found);
        const mine = message.role === "user";
        const streaming = busy && index === messages.length - 1 && message.role === "assistant";
        const documents = new Set(found.map((source) => source.documentId)).size;
        const meta = message.metadata;
        if (mine) {
          return (
            <Appear key={message.id} className="flex min-w-0 justify-end">
              <div className="max-w-[80%] min-w-0 rounded-[20px] rounded-br-lg bg-user-bubble px-4 py-2.5 text-base leading-[26px] break-words whitespace-pre-wrap">
                {text}
              </div>
            </Appear>
          );
        }
        return (
          <Appear key={message.id} className="min-w-0 max-w-full">
            <div className="mb-2 flex items-center gap-2 text-sm text-muted-foreground">
              <span className="flex size-6 items-center justify-center rounded-md bg-brand-soft text-brand-soft-foreground">
                <FileText className="size-3.5" />
              </span>
              Ассистент
            </div>
            {found.length > 0 ? (
              <Collapsible>
                <CollapsibleTrigger className="mb-3 text-left text-sm text-muted-foreground hover:text-foreground">
                  ✓ Нашёл {found.length} {found.length === 1 ? "фрагмент" : "фрагмента"} в {documents}{" "}
                  {documents === 1 ? "документе" : "документах"}
                  {meta?.retrievalMs != null
                    ? ` · ${(meta.retrievalMs / 1000).toLocaleString("ru-RU", { maximumFractionDigits: 1 })} с`
                    : ""}
                </CollapsibleTrigger>
                <CollapsibleContent className="mb-3 space-y-1 text-sm text-muted-foreground">
                  {found.map((source) => (
                    <p key={source.chunkId} className="break-words">
                      [{source.n}] {source.documentTitle}
                      {source.heading ? ` · ${source.heading}` : ""}
                    </p>
                  ))}
                </CollapsibleContent>
              </Collapsible>
            ) : null}
            {text ? (
              <AnswerBody
                text={text}
                streaming={streaming}
                activeId={active?.chunkId ?? null}
                found={found}
                onOpen={(source) => onOpenSource(source, shown.length > 0 ? shown : found)}
              />
            ) : streaming ? (
              <p className="shimmer text-sm text-muted-foreground">
                {status === "streaming" ? "Отвечаю…" : "Ищу в документах…"}
              </p>
            ) : null}
            {message.parts.map((part) => {
              if (part.type !== "tool-create_lead") return null;
              if (!("input" in part) || !part.input?.name || !part.input.contact || !part.input.summary)
                return null;
              const approvalId =
                "approval" in part && part.approval && typeof part.approval.id === "string"
                  ? part.approval.id
                  : "";
              const input = {
                name: part.input.name,
                contact: part.input.contact,
                summary: part.input.summary,
              };
              return (
                <LeadApprovalCard
                  key={part.toolCallId}
                  input={input}
                  state={part.state}
                  onApprove={() => approvalId && addToolApprovalResponse({ id: approvalId, approved: true })}
                  onDeny={() =>
                    approvalId &&
                    addToolApprovalResponse({
                      id: approvalId,
                      approved: false,
                      reason: "Пользователь отклонил заявку",
                    })
                  }
                />
              );
            })}
            {text.toLowerCase().includes(NO_ANSWER) ? (
              <p className="mt-3 text-sm text-muted-foreground">В загруженных документах ответа нет.</p>
            ) : null}
            {shown.length > 0 ? (
              <div className="mt-4">
                <p className="mb-2 text-xs text-muted-foreground">Источники · {shown.length}</p>
                <div className="grid min-w-0 gap-2 sm:grid-cols-2">
                  {shown.map((source) => (
                    <button
                      key={source.chunkId}
                      type="button"
                      onClick={() => onOpenSource(source, shown)}
                      className={cn(
                        "w-full min-w-0 max-w-full cursor-pointer rounded-xl border bg-card px-3 py-2 text-left transition-colors duration-150 hover:border-primary/40 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none",
                        active?.chunkId === source.chunkId ? "border-primary" : "border-border",
                      )}
                    >
                      <span className="flex min-w-0 items-center gap-2 text-sm">
                        <span className="cite-mark" data-open={active?.chunkId === source.chunkId}>
                          {source.n}
                        </span>
                        <span className="truncate font-medium">{source.documentTitle}</span>
                      </span>
                      <span className="mt-1 line-clamp-2 text-xs break-words text-muted-foreground">
                        {source.heading ?? (source.page ? `стр. ${source.page}` : "фрагмент")} ·{" "}
                        {previewOf(source)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
            {text && !streaming ? <MessageActions text={text} meta={meta} onRetry={onRetry} /> : null}
          </Appear>
        );
      })}
      {busy && messages.at(-1)?.role !== "assistant" ? (
        <p className="shimmer text-sm text-muted-foreground">Ищу в документах…</p>
      ) : null}
      {error ? (
        <div className="rounded-xl border border-destructive/30 bg-card px-4 py-3" role="alert">
          <p className="text-sm">{error}</p>
          <Button type="button" variant="outline" size="sm" className="mt-2" onClick={onRetry}>
            Повторить
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function MessageActions({
  text,
  meta,
  onRetry,
}: {
  text: string;
  meta: ChatUIMessage["metadata"];
  onRetry: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [vote, setVote] = useState<"up" | "down" | null>(null);
  const profile =
    meta?.profileLabel ??
    (meta?.profileId === "demo" || meta?.provider === "demo" ? "демо" : meta?.profileId);
  return (
    <div className="mt-3 flex flex-wrap items-center gap-1 text-muted-foreground">
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label="Скопировать ответ"
        onClick={() => {
          void navigator.clipboard.writeText(text).then(() => {
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1500);
          });
        }}
      >
        {copied ? <Check /> : <Copy />}
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label="Полезный ответ"
        aria-pressed={vote === "up"}
        onClick={() => setVote("up")}
      >
        <ThumbsUp />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label="Слабый ответ"
        aria-pressed={vote === "down"}
        onClick={() => setVote("down")}
      >
        <ThumbsDown />
      </Button>
      <Button type="button" variant="ghost" size="icon-sm" aria-label="Повторить" onClick={onRetry}>
        <RefreshCw />
      </Button>
      <p className="ml-auto font-mono text-[12px]">
        {[
          profile,
          meta?.isFree ? "бесплатно" : null,
          meta?.inputTokens != null ? `${(meta.inputTokens ?? 0) + (meta.outputTokens ?? 0)} ток.` : null,
          meta?.costRub != null ? formatRub(meta.costRub) : null,
          meta?.latencyMs != null
            ? `${(meta.latencyMs / 1000).toLocaleString("ru-RU", { maximumFractionDigits: 1 })} с`
            : null,
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
    </div>
  );
}
