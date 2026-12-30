import { ChoiceList } from "@context/ui/fields";
import { DialogSurface } from "@/shared/ui/dialog";
import { CloseIcon } from "@/shared/ui/icons";
import { useState } from "react";
import { ChevronDown, Folders } from "lucide-react";
import {
  type LibrarySpace,
  documentLabel,
  documentList,
  documentKeys,
  formatSize,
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

export function DocumentScope({ space, switchLibrary, ids, change, busy }: Scope & { busy: boolean }) {
  const [open, setOpen] = useState(false);
  const label = space === "examples" ? "Примеры" : "Мои документы";
  return (
    <>
      <Button
        size="sm"
        type="button"
        variant="ghost"
        disabled={busy}
        data-document-scope=""
        aria-label={label + (ids.length ? " · Выбрано " + ids.length : "") + " · Выбрать документы"}
        onClick={() => setOpen(true)}
      >
        <Folders className="max-[380px]:hidden" />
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
        <ChevronDown />
      </Button>
      {open && (
        <ScopeDialog
          space={space}
          switchLibrary={switchLibrary}
          ids={ids}
          change={change}
          close={() => setOpen(false)}
        />
      )}
    </>
  );
}

function ScopeDialog({ space, switchLibrary, ids, change, close }: Scope & { close: () => void }) {
  const [draft, setDraft] = useState(ids);
  const { data, error, refresh, checked } = useResource(
    documentKeys.list,
    documentList,
    "Не удалось получить файлы",
  );
  const ready =
    !checked || error
      ? undefined
      : data?.documents.filter((row) => row.status === "ready" && row.demo === (space === "examples"));
  const available = draft.filter((id) => ready?.some((row) => row.id === id));
  const missing = !!ready && available.length !== draft.length;
  const labels = new Map<string, number>();
  for (const row of ready ?? []) {
    const label = documentLabel(row.title, row.demo);
    labels.set(label, (labels.get(label) ?? 0) + 1);
  }
  const [reset, setReset] = useState(!ids.length);
  const needsChoice = !draft.length && !reset;
  return (
    <DialogSurface open onRequestClose={close} aria-label="Область поиска">
      <div className="kui-dialog-content">
        <div className="flex items-center justify-between">
          <h2 className="text-xl">Искать в документах</h2>
          <Button type="button" size="icon" variant="ghost" aria-label="Закрыть" onClick={close}>
            <CloseIcon />
          </Button>
        </div>
        <p className="my-3 text-sm text-muted-foreground">
          {draft.length
            ? "Выбрано файлов: " + draft.length
            : needsChoice
              ? "Отметьте файлы или выберите поиск по всему разделу."
              : "Поиск по всем готовым файлам раздела «" +
                (space === "examples" ? "Примеры" : "Мои документы") +
                "»."}
        </p>
        <Button
          type="button"
          className="mb-2"
          variant="link"
          onClick={() => {
            close();
            switchLibrary(space === "examples" ? "personal" : "examples");
          }}
        >
          {space === "examples" ? "Новый диалог по своим файлам" : "Новый диалог по примерам"}
        </Button>
        {error && <ResourceError message={error} retry={refresh} />}
        {!ready && !error && <p role="status">Загружаю…</p>}
        {ready?.length === 0 && <p>Пока нет готовых документов.</p>}
        {missing && (
          <div className="mb-2 text-sm">
            <p role="status">Недоступно файлов: {draft.length - available.length}. Уточните выбор.</p>
            <Button type="button" variant="link" onClick={() => setDraft(available)}>
              {available.length ? "Оставить доступные" : "Выбрать заново"}
            </Button>
          </div>
        )}
        <div className="max-h-[45dvh] overflow-auto">
          {ready?.length ? (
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
          ) : null}
        </div>
        {draft.length > 100 && <p role="status">Можно выбрать не более 100 файлов.</p>}
        <div className="mt-4 flex flex-wrap justify-between gap-2">
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setDraft([]);
              setReset(true);
            }}
          >
            Весь раздел
          </Button>
          <Button
            type="button"
            disabled={!ready || missing || needsChoice || draft.length > 100}
            onClick={() => {
              change(draft);
              close();
            }}
          >
            Применить
          </Button>
        </div>
      </div>
    </DialogSurface>
  );
}
