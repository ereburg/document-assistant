"use client";
import { DoneIcon } from "./icons";
import { Button } from "./button";
import "./state-tokens.css";
import "./upload-report.css";

export type UploadReportItem = {
  operation: string;
  name: string;
  state: "waiting" | "active" | "accepted" | "failed";
  message: string;
  retryable?: boolean;
};

type Props = {
  rows: readonly UploadReportItem[];
  busy: boolean;
  retry: (operation: string) => void;
  dismiss: () => void;
};

export function UploadReport({ rows, busy, retry, dismiss }: Props) {
  if (!rows.length) return null;
  return (
    <div role="region" aria-label="Результаты загрузки" data-kui-panel="" className="upload-report">
      <ul tabIndex={0} aria-label="Состояние файлов" aria-live="polite">
        {rows.map(({ operation, name, message, state, retryable }, index) => (
          <li key={operation} data-state={state}>
            <div>
              <strong title={name}>
                {rows.length > 1 && index + 1 + ". "}
                {name}
              </strong>
              <span>
                {state === "accepted" && <DoneIcon aria-hidden="true" />}
                {message}
              </span>
            </div>
            {state === "failed" && retryable && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                aria-label={"Повторить загрузку " + name + " · " + (index + 1)}
                disabled={busy}
                onClick={() => retry(operation)}
              >
                Повторить
              </Button>
            )}
          </li>
        ))}
      </ul>
      {!busy && (
        <Button type="button" size="sm" variant="ghost" onClick={dismiss}>
          Скрыть отчёт
        </Button>
      )}
    </div>
  );
}
