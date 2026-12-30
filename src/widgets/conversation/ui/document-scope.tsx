import { DocumentScopeButton } from "@context/ui/document-scope";
import { ChoiceList } from "@context/ui/fields";
import { DialogSurface } from "@/shared/ui/dialog";
import { AddIcon, CloseIcon } from "@/shared/ui/icons";
import { useState } from "react";
import Link from "next/link";
import { Folders, MessagesSquare } from "lucide-react";
import {
  type LibrarySpace,
  documentLabel,
  documentList,
  documentKeys,
  formatSize,
  pending,
} from "@/entities/document";
import { Button } from "@/shared/ui/button";
import { useResource } from "@/shared/lib/use-resource";
import { ResourceError } from "@/shared/ui/context/resource-error";

export type Scope = {
  space: LibrarySpace;
  switchLibrary: (next: LibrarySpace) => void;
  ids: string[];
  change: (ids: string[]) => void;
};

type Picker = Scope & { addDocument: () => void };
type Documents = ReturnType<typeof documentList.parse>["documents"];

export function DocumentScope({ busy, ...picker }: Picker & { busy: boolean }) {
  const { space, ids } = picker;
  const [open, setOpen] = useState(false);
  const label = space === "examples" ? "Примеры" : "Мои документы";
  return (
    <>
      <DocumentScopeButton
        label={label + (ids.length ? " · Выбрано " + ids.length : "")}
        disabled={busy}
        open={open}
        onClick={() => setOpen(true)}
      >
        <span className="max-sm:text-xs">
          {ids.length ? (
            "Выбрано"
          ) : space === "examples" ? (
            "Примеры"
          ) : (
            <>
              Мои<span className="max-sm:hidden"> документы</span>
            </>
          )}
        </span>
        {!!ids.length && ids.length}
      </DocumentScopeButton>
      {open && <ScopeDialog {...picker} close={() => setOpen(false)} />}
    </>
  );
}

type DialogProps = Picker & { close: () => void };

function ScopeDialog(props: DialogProps) {
  const { data, error, refresh, checked } = useResource(
    documentKeys.list,
    documentList,
    "Не удалось получить файлы",
    (data) => data.documents.some((row) => row.demo === (props.space === "examples") && pending(row)),
  );
  return (
    <ScopePanel {...props} documents={checked ? data?.documents : undefined} error={error} retry={refresh} />
  );
}

export function ScopePanel({
  space,
  switchLibrary,
  ids,
  change,
  close,
  addDocument,
  documents,
  error,
  retry,
}: DialogProps & {
  documents?: Documents;
  error?: string;
  retry?: () => void;
}) {
  const examples = space === "examples";
  const files = documents?.filter((row) => row.demo === examples);
  const ready = files?.filter((row) => row.status === "ready");
  const processing = files?.some(pending);
  const empty = files?.length === 0;
  return (
    <DialogSurface open onRequestClose={close} aria-label="Область поиска">
      <div className="kui-dialog-content">
        <div className="kui-title">
          <span className="kui-dialog-icon" aria-hidden>
            <Folders />
          </span>
          <h2 tabIndex={-1} data-kui-initial="" className="outline-none">
            {examples ? "Примеры" : "Мои документы"}
          </h2>
          <Button type="button" size="icon" variant="ghost" aria-label="Закрыть" onClick={close}>
            <CloseIcon />
          </Button>
        </div>
        {error ? (
          <ResourceError message={error} retry={retry} />
        ) : !ready ? (
          <p role="status">Загружаем документы…</p>
        ) : ready.length ? (
          <FileSelection ready={ready} ids={ids} change={change} close={close} />
        ) : (
          <div className="grid gap-3">
            <p role="status" className="mb-2 text-sm leading-relaxed text-muted-foreground">
              {ids.length > 0 && "Выбранные файлы недоступны. "}
              {processing
                ? "Идёт обработка. Готовые файлы появятся здесь автоматически."
                : !empty
                  ? "Не удалось обработать файлы. Подробности есть в списке документов."
                  : examples
                    ? "В этом разделе пока нет примеров."
                    : "Здесь пока нет файлов. Добавьте PDF, DOCX или Markdown, чтобы задать вопрос по документу."}
            </p>
            {empty ? (
              !examples && (
                <Button
                  type="button"
                  size="lg"
                  onClick={() => {
                    addDocument();
                    close();
                  }}
                >
                  <AddIcon />
                  Добавить документ
                </Button>
              )
            ) : (
              <Button size="lg" asChild>
                <Link href="/documents" prefetch={false}>
                  Открыть документы
                </Link>
              </Button>
            )}
            <Button
              type="button"
              size="lg"
              variant={empty && examples ? "default" : "outline"}
              onClick={() => {
                close();
                switchLibrary(examples ? "personal" : "examples");
              }}
            >
              {examples ? (
                <>
                  <Folders />К своим документам
                </>
              ) : (
                <>
                  <MessagesSquare />
                  Перейти к примерам
                </>
              )}
            </Button>
          </div>
        )}
      </div>
    </DialogSurface>
  );
}

function FileSelection({
  ready,
  ids,
  change,
  close,
}: Pick<DialogProps, "ids" | "change" | "close"> & { ready: Documents }) {
  const [draft, setDraft] = useState(ids);
  const available = draft.filter((id) => ready.some((row) => row.id === id));
  const missing = available.length !== draft.length;
  const labels = new Map<string, number>();
  for (const row of ready) {
    const label = documentLabel(row.title, row.demo);
    labels.set(label, (labels.get(label) ?? 0) + 1);
  }
  const [reset, setReset] = useState(!ids.length);
  const needsChoice = !draft.length && !reset;
  const unchanged = draft.length === ids.length && draft.every((id) => ids.includes(id));
  return (
    <div className="grid gap-4">
      <p className="text-sm text-muted-foreground" role="status">
        {draft.length
          ? "Выбрано файлов: " + draft.length
          : needsChoice
            ? "Отметьте файлы или выберите весь раздел."
            : "Поиск по всем файлам. Отметьте нужные, чтобы сузить поиск."}
      </p>
      {missing && (
        <div className="mb-2 text-sm">
          <p role="status">Недоступно файлов: {draft.length - available.length}. Уточните выбор.</p>
          <Button type="button" variant="link" onClick={() => setDraft(available)}>
            {available.length ? "Оставить доступные" : "Выбрать заново"}
          </Button>
        </div>
      )}
      <div className="max-h-[45dvh] overflow-auto">
        <ChoiceList
          label="Готовые документы"
          items={ready.map((row) => {
            const label = documentLabel(row.title, row.demo);
            const detail =
              labels.get(label)! > 1
                ? [
                    new Date(row.createdAt).toLocaleString("ru-RU"),
                    formatSize(row.sizeBytes),
                    row.id.slice(0, 6),
                  ].join(" · ")
                : undefined;
            return { id: row.id, label, detail };
          })}
          value={draft}
          onChange={(next) => {
            setReset(false);
            setDraft(next);
          }}
        />
      </div>
      {draft.length > 100 && <p role="status">Можно выбрать не более 100 файлов.</p>}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          className="flex-1"
          variant="outline"
          disabled={reset && !draft.length}
          onClick={() => {
            setDraft([]);
            setReset(true);
          }}
        >
          Весь раздел
        </Button>
        <Button
          type="button"
          className="flex-1"
          disabled={unchanged || missing || needsChoice || draft.length > 100}
          onClick={() => {
            change(draft);
            close();
          }}
        >
          Применить
        </Button>
      </div>
    </div>
  );
}
