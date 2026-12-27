import { useState } from "react";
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

type Props = Scope & { ask: (text: string) => void; busy: boolean; stop: () => void };

export function Composer({ ask, busy, stop, ids, change }: Props) {
  const router = useRouter();
  const uploader = useUploadDocument();
  const [input, setInput] = useState("");
  return (
    <form
      className="chat-width mx-auto w-full shrink-0 pt-2 sm:mb-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
      onSubmit={(event) => {
        event.preventDefault();
        if (busy || !input.trim()) return;
        ask(input.trim());
        setInput("");
      }}
    >
      <UploadBusy />
      <InputGroup className="ask-box gap-1 p-2 sm:p-3">
        <InputGroupTextarea
          value={input}
          rows={1}
          maxLength={8000}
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
            <ProviderPicker />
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
                disabled={!input.trim()}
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
