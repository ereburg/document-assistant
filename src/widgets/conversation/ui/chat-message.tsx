import { DemoExamples } from "./demo";
import { memo, useState } from "react";
import { ArrowUpRight, FileText, ChevronDown } from "lucide-react";
import { Mark } from "@/shared/ui/context/brand";
import { AnswerActions } from "@/widgets/conversation/ui/answer-actions";
import { Bubble, BubbleContent } from "@/shared/ui/context/bubble";
import { Message, MessageContent, MessageFooter, MessageHeader } from "@/shared/ui/context/message";
import type { ChatUIMessage, CitationSource } from "@/entities/chat-message";
import { documentLabel, sentenceRange } from "@/entities/document";
import { NO_ANSWER, followUps, inlineFact, matchingPassage, parseCitations } from "@/entities/chat-message";
import { LeadApproval, type Approval } from "@/widgets/conversation/ui/lead-approval";
import type { Selection } from "@/widgets/conversation/ui/source-panel";

export function messageText(message: ChatUIMessage) {
  return message.parts
    .filter((part) => part.type === "text")
    .map((part) => part.text)
    .join("");
}

function messageCitations(message: ChatUIMessage): CitationSource[] {
  const part = message.parts.find((item) => item.type === "data-citations");
  return part?.type === "data-citations" ? part.data : [];
}

function rub(value: number) {
  return `${value.toFixed(4)} ₽`;
}

type Props = {
  demo?: boolean;
  message: ChatUIMessage;
  active: Selection | null;
  open: (selection: Selection) => void;
  approve: Approval;
  remaining?: number;
  ask?: (question: string) => void;
  question?: string;
};

export const ChatMessage = memo(function ChatMessage({
  demo,
  message,
  active,
  open,
  approve,
  ask,
  remaining = Infinity,
  question,
}: Props) {
  const meta = message.metadata;
  const [expanded, setExpanded] = useState(false);
  const mine = message.role === "user";
  const raw = messageText(message);
  const text = demo && !mine && raw === NO_ANSWER ? "В документах этого нет." : raw;
  const { parts, used, other, refused } = parseCitations(text, mine ? [] : messageCitations(message));
  const suggestions = ask ? followUps(used, question ?? "").filter((label) => label.length <= remaining) : [];
  function select(source: CitationSource, trigger: HTMLButtonElement, claim = "") {
    open({ source, trigger, claim, messageId: message.id });
  }
  return (
    <Message align={mine ? "end" : "start"}>
      <MessageContent>
        {!mine && (
          <MessageHeader className="author">
            <Mark />
            {demo ? "Контекст" : "Ассистент"}
          </MessageHeader>
        )}
        {text && (
          <Bubble align={mine ? "end" : "start"} variant={mine ? "muted" : "ghost"}>
            <BubbleContent
              className={
                mine ? "question" : !demo && text.length <= 135 && used.length ? "answer short" : "answer"
              }
            >
              {parts.map((part, i) => {
                if (typeof part !== "string") return null;
                const source = parts[i + 1];
                if (!source || typeof source === "string") return part;
                const fact = text.length <= 135 ? inlineFact(part, source.content) : undefined;
                return (
                  <span key={i}>
                    {fact?.before ?? part}
                    <button
                      type="button"
                      title={source.documentTitle}
                      aria-label={`Источник [${source.n}] — ${fact ? fact.label + ", " : ""}${source.documentTitle}`}
                      aria-pressed={active?.messageId === message.id && active.source.n === source.n}
                      className={
                        fact
                          ? "fact"
                          : "inline-flex min-h-6 min-w-7 items-center justify-center rounded-md bg-primary/10 px-1 text-sm leading-6 font-bold text-primary hover:bg-primary/20 aria-pressed:bg-primary aria-pressed:text-primary-foreground"
                      }
                      onClick={(event) => select(source, event.currentTarget, part)}
                    >
                      {fact?.label ?? `[${source.n}]`}
                    </button>
                    {fact?.after}
                  </span>
                );
              })}
            </BubbleContent>
          </Bubble>
        )}
        {demo && refused && ask && remaining > 0 && (
          <div className="w-full">
            <p className="mb-3 text-sm text-muted-foreground">
              Попробуйте спросить о том, что есть в памятке или тарифах.
            </p>
            <DemoExamples ask={ask} recovery remaining={remaining} />
          </div>
        )}
        {used.map((source) => {
          const claim = String(parts[parts.indexOf(source) - 1]);
          const match = matchingPassage(source.content, claim);
          const paragraph =
            match &&
            source.content
              .slice(...sentenceRange(source.content, source.content.indexOf(match), match.length))
              .trim();
          const focused = paragraph && paragraph.length <= 215 ? paragraph : null;
          const start = Math.max(0, source.content.indexOf(match) - 70);
          const excerpt = source.content.slice(start, start + 215).trim();
          return (
            <button
              key={source.n}
              type="button"
              className="quote-card"
              aria-pressed={active?.messageId === message.id && active.source.n === source.n}
              onClick={(event) => select(source, event.currentTarget, claim)}
            >
              <span className="sr-only">Открыть цитату {source.n} из </span>
              <span className="flex items-center gap-2 text-[13px]">
                <FileText size={17} className="shrink-0 text-primary" />
                <strong title={source.documentTitle} className="min-w-0 truncate text-primary">
                  {documentLabel(source.documentTitle, source.demo)}
                </strong>
                {source.page && <span className="shrink-0 text-muted-foreground">стр. {source.page}</span>}
                {source.heading && (
                  <span className="hidden min-w-0 truncate text-muted-foreground sm:block">
                    / {source.heading}
                  </span>
                )}
                <ArrowUpRight className="ml-auto shrink-0 text-primary" size={16} />
              </span>
              <span className="mt-3 block border-l-2 border-primary pl-3 leading-relaxed wrap-anywhere">
                «{focused ?? (start ? "…" : "") + excerpt + (start + 215 < source.content.length ? "…" : "")}»
              </span>
            </button>
          );
        })}
        {message.parts.map(
          (part) =>
            part.type === "tool-create_lead" && (
              <LeadApproval key={part.toolCallId} part={part} addToolApprovalResponse={approve} />
            ),
        )}
        {text && !refused && other.length > 0 && (
          <details className="text-sm text-muted-foreground">
            <summary className="w-fit cursor-pointer py-1">Ещё найдено фрагментов · {other.length}</summary>
            {other.map((source) => (
              <button
                key={source.chunkId}
                type="button"
                className="block w-full py-2 text-left wrap-anywhere hover:underline"
                onClick={(event) => select(source, event.currentTarget)}
              >
                [{source.n}] {source.documentTitle}
                {source.page ? ` · стр. ${source.page}` : ""}
              </button>
            ))}
          </details>
        )}
        {meta?.missingSources?.map((n) => (
          <p key={n} className="text-sm text-muted-foreground">
            Источник [{n}] больше недоступен
          </p>
        ))}
        {meta?.aborted && <p className="text-sm text-muted-foreground">Ответ прерван</p>}
        {message.role === "assistant" && (meta || text) ? (
          <MessageFooter className="flex-wrap gap-2">
            {text && <AnswerActions id={message.id} text={text} />}
            {meta && (
              <>
                <button
                  type="button"
                  className="flex items-center gap-1.5 rounded-md py-2 hover:text-primary"
                  aria-expanded={expanded}
                  onClick={() => setExpanded(!expanded)}
                >
                  Об ответе
                  <ChevronDown className={expanded ? "size-3 rotate-180" : "size-3"} />
                </button>
                {expanded && (
                  <p className="w-full leading-5 wrap-anywhere">
                    {[
                      meta.model ? `${meta.provider} · ${meta.model}` : null,
                      !meta.usageMissing && meta.inputTokens != null
                        ? `${meta.inputTokens}+${meta.outputTokens ?? 0} токенов`
                        : null,
                      !meta.usageMissing && meta.costRub != null ? rub(meta.costRub) : null,
                      meta.retrievalMs != null ? `поиск ${meta.retrievalMs} мс` : null,
                      meta.firstTokenMs != null ? `первый токен ${meta.firstTokenMs} мс` : null,
                      meta.latencyMs != null ? `${(meta.latencyMs / 1000).toFixed(1)} с` : null,
                      meta.usageMissing ? "нет данных о токенах и стоимости" : null,
                      meta.toolsUnavailable ? "инструменты недоступны у этой модели" : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                )}
              </>
            )}
          </MessageFooter>
        ) : null}
        {ask && suggestions.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-2">
            {suggestions.map((label) => (
              <button
                type="button"
                key={label}
                onClick={() => ask(label)}
                className="suggestion rounded-full border border-border px-3 py-2 text-left text-[13px] text-muted-foreground hover:bg-accent hover:text-accent-foreground"
              >
                <span aria-hidden>↳ </span>
                {label}
              </button>
            ))}
          </div>
        )}
      </MessageContent>
    </Message>
  );
});
