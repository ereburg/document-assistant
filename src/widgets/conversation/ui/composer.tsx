import { Tooltip } from "@/shared/ui/feedback";
import { Action } from "@/shared/ui/button";
import { AddIcon, SendIcon, StopIcon } from "@/shared/ui/icons";
import { useState, useRef, useEffect } from "react";
import type { Profiles } from "../model/quota";
import { maxQuestionChars } from "@/entities/chat-message";
import { rememberLibrarySpace } from "@/entities/document";
import { useRouter } from "next/navigation";
import { useUploadDocument, UploadBusy, UploadReport } from "@/features/upload-document";
import { ProviderPicker } from "@/widgets/conversation/ui/provider-picker";

import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "@/shared/ui/context/input-group";

import { DocumentScope, type Scope } from "@/widgets/conversation/ui/document-scope";
import { LibraryActions, type LibraryState } from "./welcome";

type Props = Scope & {
  libraryState?: LibraryState;
  retryLibrary: () => void;
  initialText?: string;
  onDraft: (text: string) => void;
  profiles?: Profiles;
  warning?: React.ReactNode;
  remaining: number;
  continueChat: (text: string) => void;
  ask: (text: string) => boolean;
  busy: boolean;
  stop: () => void;
};

export function Composer({
  libraryState,
  retryLibrary,
  profiles,
  warning,
  initialText,
  space,
  switchLibrary,
  onDraft,
  remaining,
  continueChat,
  ask,
  busy,
  stop,
  ids,
  change,
}: Props) {
  const router = useRouter();
  const uploader = useUploadDocument({
    onComplete: () => {
      rememberLibrarySpace("personal");
      sessionStorage.removeItem("da-active-conversation");
      router.push("/documents");
    },
  });
  const [input, setInput] = useState(initialText ?? "");
  const field = useRef<HTMLTextAreaElement>(null);
  const attachment = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (initialText && !window.matchMedia("(pointer: coarse)").matches) field.current?.focus();
  }, [initialText]);
  const length = input.trim().length;
  const tooLong = length > maxQuestionChars;
  const full = remaining === 0 || length > remaining;
  const blocked = tooLong || full;
  function checkForNewFiles() {
    // Files can arrive in another tab while the composer already has focus.
    if (libraryState === "empty" || libraryState === "failed") retryLibrary();
  }
  return (
    <form
      className="chat-width relative mx-auto w-full shrink-0 pt-2 sm:mb-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
      onSubmit={(event) => {
        event.preventDefault();
        if (busy || blocked || libraryState || !input.trim()) return;
        if (ask(input.trim())) {
          setInput("");
          onDraft("");
          if (window.matchMedia("(pointer: coarse)").matches) field.current?.blur();
        }
      }}
    >
      {warning}
      <UploadBusy />
      <UploadReport uploader={uploader} />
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
              <Action
                type="button"
                className="font-medium text-foreground underline underline-offset-4"
                onClick={() => continueChat(input)}
              >
                {length ? "Перенести в новый чат" : "Начать новый чат"}
              </Action>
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
          onFocus={() => {
            if (length) checkForNewFiles();
          }}
          onChange={(event) => {
            if (!length && event.target.value.trim()) checkForNewFiles();
            setInput(event.target.value);
            onDraft(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              if (length) checkForNewFiles();
              event.currentTarget.form?.requestSubmit();
            }
          }}
        />
        <InputGroupAddon align="block-end" className="justify-between gap-1 p-0">
          <div className="flex min-w-0 items-center">
            <Tooltip
              text="Прикрепить файл"
              describe={false}
              trigger={
                <InputGroupButton asChild size="icon-sm" variant="ghost">
                  <label
                    aria-label="Прикрепить файл"
                    aria-disabled={busy || uploader.busy}
                    aria-busy={uploader.busy}
                    className="relative cursor-pointer"
                  >
                    <AddIcon />
                    <input
                      ref={attachment}
                      type="file"
                      accept=".pdf,.md,.docx,.markdown"
                      className="sr-only"
                      disabled={busy || uploader.busy}
                      multiple
                      onChange={(event) => {
                        void uploader.uploadFiles(Array.from(event.target.files ?? []));
                        event.target.value = "";
                      }}
                    />
                  </label>
                </InputGroupButton>
              }
            />
            <DocumentScope
              addDocument={() => attachment.current?.click()}
              space={space}
              switchLibrary={switchLibrary}
              ids={ids}
              change={change}
              busy={busy || uploader.busy}
            />
          </div>
          <div className="ml-auto flex items-center gap-1">
            <ProviderPicker data={profiles} />
            {busy ? (
              <InputGroupButton
                type="button"
                variant="destructive"
                className="ml-2 size-11 rounded-full sm:size-10"
                aria-label="Стоп"
                onClick={stop}
              >
                <StopIcon />
              </InputGroupButton>
            ) : (
              <InputGroupButton
                type="submit"
                variant="default"
                className="ml-2 size-11 rounded-full sm:size-10"
                aria-label="Спросить"
                disabled={blocked || !!libraryState || !input.trim()}
              >
                <SendIcon />
              </InputGroupButton>
            )}
          </div>
        </InputGroupAddon>
      </InputGroup>
      {libraryState && (
        <LibraryActions
          state={libraryState}
          add={() => attachment.current?.click()}
          examples={() => switchLibrary("examples")}
          retry={retryLibrary}
          disabled={busy || uploader.busy}
        />
      )}
    </form>
  );
}
