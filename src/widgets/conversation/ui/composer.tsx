import { useState, useRef, useEffect } from "react";
import type { Profiles } from "../model/quota";
import { maxQuestionChars } from "@/entities/chat-message";
import { useRouter } from "next/navigation";
import { useUploadDocument, UploadBusy } from "@/features/upload-document";
import { ProviderPicker } from "@/widgets/conversation/ui/provider-picker";
import { ArrowUp, Square, Plus } from "lucide-react";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "@/shared/ui/context/input-group";

import { DocumentScope, type Scope } from "@/widgets/conversation/ui/document-scope";

type Props = Scope & {
  initialText?: string;
  profiles?: Profiles;
  warning?: React.ReactNode;
  remaining: number;
  continueChat: (text: string) => void;
  ask: (text: string) => boolean;
  busy: boolean;
  stop: () => void;
};

export function Composer({
  profiles,
  warning,
  initialText,
  remaining,
  continueChat,
  ask,
  busy,
  stop,
  ids,
  change,
}: Props) {
  const router = useRouter();
  const uploader = useUploadDocument();
  const [input, setInput] = useState(initialText ?? "");
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (initialText) field.current?.focus();
  }, [initialText]);
  const length = input.trim().length;
  const tooLong = length > maxQuestionChars;
  const full = remaining === 0 || length > remaining;
  const blocked = tooLong || full;
  return (
    <form
      className="chat-width relative mx-auto w-full shrink-0 pt-2 sm:mb-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
      onSubmit={(event) => {
        event.preventDefault();
        if (busy || blocked || !input.trim()) return;
        if (ask(input.trim())) setInput("");
      }}
    >
      {warning}
      <UploadBusy />
      {blocked && (
        <div
          id="question-limit"
          role="status"
          className="mb-2 flex flex-wrap items-center justify-between gap-1 px-2 text-sm text-muted-foreground"
        >
          {tooLong ? (
            <span>
              Сократите вопрос на {length - maxQuestionChars} симв. Лимит — {maxQuestionChars}.
            </span>
          ) : (
            <>
              <span>{remaining ? "Вопрос не помещается в историю." : "Достигнут лимит диалога."}</span>
              <button
                type="button"
                className="font-medium text-foreground underline underline-offset-4"
                onClick={() => continueChat(input)}
              >
                {length ? "Перенести в новый чат" : "Начать новый чат"}
              </button>
            </>
          )}
        </div>
      )}
      <InputGroup className="ask-box gap-1 p-2 sm:p-3">
        <InputGroupTextarea
          ref={field}
          aria-describedby={blocked ? "question-limit" : undefined}
          aria-invalid={tooLong || undefined}
          value={input}
          rows={1}
          className="max-h-[min(25dvh,10rem)] min-h-12 px-2 py-2 text-base"
          aria-label="Вопрос по документам"
          placeholder="Спросите по документам…"
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }}
        />
        <InputGroupAddon align="block-end" className="justify-between gap-1 p-0">
          <div className="flex min-w-0 items-center gap-2">
            <InputGroupButton asChild size="icon-sm" variant="ghost">
              <label
                aria-label="Прикрепить файл"
                aria-disabled={uploader.busy}
                className="relative cursor-pointer"
                title="Прикрепить файл"
              >
                <Plus />
                <input
                  type="file"
                  accept=".pdf,.md,.docx,.markdown"
                  className="sr-only"
                  disabled={busy || uploader.busy}
                  onChange={async (event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (!file) return;
                    const result = await uploader.uploadFile(file).catch(() => null);
                    if (result) router.push("/documents");
                  }}
                />
              </label>
            </InputGroupButton>
            <DocumentScope ids={ids} change={change} busy={busy} />
          </div>
          <div className="ml-auto flex items-center gap-1">
            <ProviderPicker data={profiles} />
            {busy ? (
              <InputGroupButton
                type="button"
                variant="destructive"
                className="size-10 rounded-full"
                aria-label="Стоп"
                onClick={stop}
              >
                <Square />
              </InputGroupButton>
            ) : (
              <InputGroupButton
                type="submit"
                variant="default"
                className="size-10 rounded-full"
                aria-label="Спросить"
                disabled={blocked || !input.trim()}
              >
                <ArrowUp />
              </InputGroupButton>
            )}
          </div>
        </InputGroupAddon>
      </InputGroup>
    </form>
  );
}
