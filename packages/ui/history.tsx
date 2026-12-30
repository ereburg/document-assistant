"use client";
import { useId, useRef, useState } from "react";
import { Ellipsis, Pencil } from "lucide-react";
import { Button } from "./button";
import { ConfirmDialog, Dialog } from "./dialog";
import { Alert, DropdownMenu } from "./feedback";
import { FieldError, Input } from "./fields";
import { DeleteIcon } from "./icons";
import "./history.css";

type Row = { id: string; title: string };
export type HistoryChange = { id: string; kind: "rename"; title: string } | { id: string; kind: "delete" };
type Props = {
  row: Row;
  change: (command: HistoryChange) => Promise<void>;
};

export function HistoryEditor({
  row,
  kind,
  close,
  change,
}: Props & { kind: HistoryChange["kind"]; close: () => void }) {
  const titleRef = useRef<HTMLInputElement>(null);
  const errorId = useId();
  const [busy, setBusy] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const [failed, setFailed] = useState(false);
  if (kind === "delete") {
    return (
      <ConfirmDialog
        open
        title="Удалить диалог?"
        icon={<DeleteIcon />}
        subject={row.title}
        confirmLabel="Удалить"
        pendingLabel="Удаляю…"
        errorLabel="Не удалось удалить диалог. Попробуйте ещё раз."
        onRequestClose={close}
        onConfirm={() => change({ id: row.id, kind })}
        onConfirmed={close}
      >
        Все сообщения диалога будут удалены. Документы останутся.
      </ConfirmDialog>
    );
  }
  async function submit() {
    if (busy) return;
    const title = titleRef.current?.value.trim();
    if (!title) {
      setInvalid(true);
      titleRef.current?.focus();
      return;
    }
    setBusy(true);
    setFailed(false);
    try {
      await change({ id: row.id, kind: "rename", title });
      close();
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }
  return (
    <Dialog open title="Переименовать диалог" locked={busy} initialFocus={titleRef} onRequestClose={close}>
      <form
        className="history-rename"
        noValidate
        aria-busy={busy}
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <label>
          Название диалога
          <Input
            ref={titleRef}
            name="title"
            required
            maxLength={120}
            defaultValue={row.title.slice(0, 120)}
            disabled={busy}
            aria-invalid={invalid}
            aria-describedby={invalid ? errorId : undefined}
            onChange={() => {
              setInvalid(false);
              setFailed(false);
            }}
          />
        </label>
        <FieldError id={errorId}>{invalid && "Введите название диалога"}</FieldError>
        {failed && <Alert tone="error">Изменения не сохранены. Попробуйте ещё раз.</Alert>}
        <div className="history-rename-actions">
          <Button type="button" disabled={busy} variant="ghost" onClick={close}>
            Отмена
          </Button>
          <Button type="submit" busy={busy}>
            {failed ? "Повторить" : "Сохранить"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

// Commands always target the clicked identifier, even when titles coincide.
export function HistoryMenu({
  row,
  disabled,
  change,
  archived,
}: Props & { disabled?: boolean; archived?: boolean }) {
  const [kind, setKind] = useState<HistoryChange["kind"]>();
  const label = "Действия с диалогом «" + row.title + "»";
  return (
    <>
      <DropdownMenu
        label={label}
        trigger={
          <Button size="icon-sm" variant="ghost" disabled={disabled} aria-label={label}>
            <Ellipsis />
          </Button>
        }
      >
        {!archived && (
          <>
            <button type="button" role="menuitem" tabIndex={-1} onClick={() => setKind("rename")}>
              <Pencil />
              Переименовать диалог
            </button>
            <hr />
          </>
        )}
        <button type="button" role="menuitem" tabIndex={-1} data-danger="" onClick={() => setKind("delete")}>
          <DeleteIcon />
          Удалить диалог
        </button>
      </DropdownMenu>
      {kind && <HistoryEditor row={row} kind={kind} change={change} close={() => setKind(undefined)} />}
    </>
  );
}
