import { Action, IconAction } from "@context/ui/button";
import { CloseIcon } from "@context/ui/icons";
import { Columns2, CalendarDays, ChevronRight, Files, ReceiptText, ScanText, SearchX } from "lucide-react";
import { Modal } from "./controls";
import { scenarios, type Scenario } from "./scenarios";

const icons = {
  receipt: ReceiptText,
  compare: Columns2,
  rental: CalendarDays,
  overview: Files,
  scan: ScanText,
  missing: SearchX,
};
export function ScenarioPicker({
  choose,
  close,
}: {
  choose: (scenario: Scenario) => void;
  close: () => void;
}) {
  return (
    <Modal name="Примеры вопросов" close={close} kind="examples">
      <div className="row">
        <h2>Примеры вопросов</h2>
        <IconAction className="icon" label="Закрыть примеры" onClick={close}>
          <CloseIcon />
        </IconAction>
      </div>
      <p>Откроется новый диалог. Для ответа на выбранный вопрос используются только вымышленные документы.</p>
      {scenarios.map((s) => {
        const Icon = icons[s.id];
        return (
          <Action key={s.id} onClick={() => choose(s)}>
            <span className="tile">
              <Icon />
            </span>
            <span>
              <strong>{s.title}</strong>
              <small>{s.question}</small>
            </span>
            <ChevronRight />
          </Action>
        );
      })}
    </Modal>
  );
}
