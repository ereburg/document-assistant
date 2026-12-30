import { useState } from "react";
import { ChoiceList } from "@context/ui/fields";
import { Button, IconAction } from "@context/ui/button";
import { CloseIcon } from "@context/ui/icons";
import type { DocumentItem } from "./model";
import { fileLabels } from "./scope";
import { Modal } from "./controls";

export function ScopeDialog({
  files,
  ids,
  apply,
  close,
  samples,
}: {
  files: DocumentItem[];
  ids: string[];
  apply: (ids: string[]) => void;
  close: () => void;
  samples: boolean;
}) {
  const labels = fileLabels(files);
  const [draft, setDraft] = useState(ids);
  return (
    <Modal name="Выбор документов" kind="pick-documents" close={close}>
      <div className="row">
        <h2 tabIndex={-1} data-kui-initial="">
          Искать в документах
        </h2>
        <IconAction label="Закрыть" onClick={close}>
          <CloseIcon />
        </IconAction>
      </div>
      <p>Отметьте один или несколько файлов. Поиск будет ограничен вашим выбором.</p>
      <ChoiceList
        label="Готовые документы"
        items={files.map((doc, i) => ({ id: doc.id, label: labels[i] }))}
        value={draft}
        onChange={setDraft}
      />
      <div className="scope-actions">
        <Button variant="ghost" onClick={() => apply([])}>
          {samples ? "Все примеры" : "Все документы"}
        </Button>
        <Button disabled={!draft.length} onClick={() => apply(draft)}>
          Применить{draft.length ? " · " + draft.length : ""}
        </Button>
      </div>
    </Modal>
  );
}
