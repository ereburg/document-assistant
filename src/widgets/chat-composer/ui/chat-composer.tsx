"use client";

import { ArrowUp, Files, Paperclip, Square } from "lucide-react";
import { Spinner } from "@/shared/ui/spinner";
import { useEffect, useRef, useState } from "react";
import type { DocumentDto } from "@/entities/document/model/types";
import { setDocumentScope, useDocumentScope } from "@/features/select-model";
import { cn } from "@/shared/lib/cn";
import { useKeyboardNav } from "@/shared/lib/keyboard-nav";
import { Button } from "@/shared/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/shared/ui/dropdown-menu";

export function ChatComposer({
  value,
  onChange,
  onSubmit,
  onStop,
  busy,
  documents,
  onAttach,
  uploading = false,
  placeholder = "Спросите по загруженным документам…",
}: {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onStop: () => void;
  busy: boolean;
  documents: DocumentDto[];
  onAttach: (file: File) => void;
  uploading?: boolean;
  placeholder?: string;
}) {
  const area = useRef<HTMLTextAreaElement>(null);
  const keyboard = useKeyboardNav();
  const [focused, setFocused] = useState(false);
  const scope = useDocumentScope();
  const ready = documents.filter((document) => document.status === "ready");
  const current =
    scope === "all"
      ? "Все документы"
      : (ready.find((document) => document.id === scope)?.title ?? "Все документы");

  useEffect(() => {
    const node = area.current;
    if (!node) return;
    node.style.height = "0px";
    node.style.height = `${Math.min(node.scrollHeight, 200)}px`;
  }, [value]);

  return (
    <form
      data-composer
      data-keyboard-focus={keyboard && focused ? "true" : "false"}
      className="composer-shadow rounded-3xl border border-border bg-card data-[keyboard-focus=true]:border-foreground/30"
      onSubmit={(event) => {
        event.preventDefault();
        if (busy) onStop();
        else onSubmit();
      }}
    >
      <label className="block px-4 pt-3">
        <span className="sr-only">Вопрос</span>
        <textarea
          ref={area}
          value={value}
          rows={2}
          placeholder={placeholder}
          className="max-h-52 min-h-12 w-full resize-none border-0 bg-transparent text-base leading-6 shadow-none outline-none ring-0 placeholder:text-muted-foreground focus:border-0 focus:shadow-none focus:outline-none focus:ring-0 focus-visible:border-0 focus-visible:shadow-none focus-visible:outline-none focus-visible:ring-0"
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              if (!busy) onSubmit();
            }
          }}
        />
      </label>
      <div className="flex items-center gap-1 px-2 pb-2">
        {uploading ? (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="rounded-full"
            aria-label="Прикрепить файл"
            aria-disabled="true"
            disabled
          >
            <Spinner aria-hidden />
          </Button>
        ) : (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="rounded-full"
            aria-label="Прикрепить файл"
            asChild
          >
            <label>
              <Paperclip />
              <input
                className="sr-only"
                type="file"
                accept=".pdf,.docx,.md,.markdown,application/pdf"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (file) onAttach(file);
                }}
              />
            </label>
          </Button>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-8 max-w-[220px] rounded-full px-2 font-normal text-muted-foreground"
              >
                <Files data-icon="inline-start" />
                <span className="truncate">{current}</span>
              </Button>
            }
          />
          <DropdownMenuContent align="start" className="w-72">
            <DropdownMenuRadioGroup value={scope} onValueChange={setDocumentScope}>
              <DropdownMenuRadioItem value="all">Все документы</DropdownMenuRadioItem>
              {ready.map((document) => (
                <DropdownMenuRadioItem key={document.id} value={document.id}>
                  <span className="truncate">{document.title}</span>
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        <Button
          type="submit"
          size="icon"
          disabled={!busy && value.trim().length === 0}
          aria-label={busy ? "Остановить" : "Отправить"}
          className={cn(
            "ml-auto size-9 rounded-full bg-foreground text-background hover:bg-foreground/90 hover:scale-[1.04] active:scale-95",
          )}
        >
          {busy ? <Square className="size-3.5 fill-current" /> : <ArrowUp />}
        </Button>
      </div>
    </form>
  );
}
