"use client";

import { Check, ChevronLeft, ChevronRight, Copy, ExternalLink } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import type { CitationSource } from "@/entities/source/model/types";
import { documentKind } from "@/entities/document/model/status";
import { routes } from "@/shared/config/routes";
import { Button } from "@/shared/ui/button";

function highlight(content: string, answer: string) {
  const plain = answer.replace(/\[\d+\]/g, "").replace(/\s+/g, " ");
  return content.split(/(?<=[.!?])\s+/).map((sentence, index) => {
    const probe = sentence.replace(/\s+/g, " ").trim().slice(0, 48);
    const hit = probe.length > 18 && plain.includes(probe);
    return (
      <span key={`${index}-${sentence.slice(0, 12)}`} className={hit ? "source-highlight" : undefined}>
        {sentence}
        {index < content.split(/(?<=[.!?])\s+/).length - 1 ? " " : ""}
      </span>
    );
  });
}

export function SourceViewer({
  source,
  index,
  total,
  relevance,
  answer,
  onPrev,
  onNext,
  onClose,
}: {
  source: CitationSource;
  index: number;
  total: number;
  relevance: number;
  answer: string;
  onPrev: () => void;
  onNext: () => void;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const kind = documentKind(source.documentTitle, source.documentTitle);
  const shown = Math.max(0, Math.min(1, relevance));
  let body = source.content.trim();
  if (source.heading && body.startsWith(source.heading)) body = body.slice(source.heading.length).trim();

  async function copyFragment() {
    await navigator.clipboard.writeText(source.content);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-border px-4">
        <p className="text-sm font-medium">Источник {source.n}</p>
        <div className="ml-auto flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={onPrev}
            disabled={index <= 0}
            aria-label="Предыдущий источник"
          >
            <ChevronLeft />
          </Button>
          <span className="font-mono text-xs text-muted-foreground">
            {index + 1} / {total}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={onNext}
            disabled={index >= total - 1}
            aria-label="Следующий источник"
          >
            <ChevronRight />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={onClose}
            aria-label="Закрыть источник"
          >
            ×
          </Button>
        </div>
      </header>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">
        <div>
          <p className="truncate text-sm font-medium">{source.documentTitle}</p>
          <p className="text-xs text-muted-foreground">
            {kind}
            {source.page ? ` · стр. ${source.page}` : " · демо-корпус"}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5 text-xs text-muted-foreground">
          {source.heading ? (
            <span className="rounded-md bg-secondary px-2 py-1">Раздел «{source.heading}»</span>
          ) : null}
          {source.flagged ? (
            <span className="rounded-md bg-warning-soft px-2 py-1 text-warning">Помечен при индексации</span>
          ) : null}
        </div>
        <div className="rounded-xl border border-border bg-card p-4 text-sm leading-6 whitespace-pre-wrap">
          {highlight(body, answer)}
        </div>
        <div>
          <div className="mb-1 flex justify-between text-xs text-muted-foreground">
            <span>Релевантность фрагмента</span>
            <span className="font-mono">
              {shown.toLocaleString("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
            <div
              className="h-full rounded-full bg-primary"
              style={{ width: `${Math.round(shown * 100)}%` }}
            />
          </div>
          <p className="mt-2 text-xs text-muted-foreground">Гибридный поиск: векторный + полнотекстовый</p>
        </div>
      </div>
      <footer className="flex shrink-0 gap-2 border-t border-border p-3">
        <Button type="button" variant="outline" size="sm" asChild>
          <Link href={`${routes.document(source.documentId)}#chunk-${source.chunkId}`}>
            <ExternalLink data-icon="inline-start" />
            Открыть в документе
          </Link>
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => void copyFragment()}>
          {copied ? <Check data-icon="inline-start" /> : <Copy data-icon="inline-start" />}
          {copied ? "Скопировано" : "Скопировать фрагмент"}
        </Button>
      </footer>
    </div>
  );
}
