import { Columns2, CalendarDays, ChevronRight, Files, ReceiptText, ScanText, SearchX, X } from "lucide-react";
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
        <button className="icon" aria-label="Закрыть примеры" onClick={close}>
          <X />
        </button>
      </div>
      <p>Откроется новый диалог. Для ответа на выбранный вопрос используются только вымышленные документы.</p>
      {scenarios.map((s) => {
        const Icon = icons[s.id];
        return (
          <button key={s.id} onClick={() => choose(s)}>
            <span className="tile">
              <Icon />
            </span>
            <span>
              <strong>{s.title}</strong>
              <small>{s.question}</small>
            </span>
            <ChevronRight />
          </button>
        );
      })}
    </Modal>
  );
}
