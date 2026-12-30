import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { UploadReport, type UploadReportItem } from "@context/ui/upload-report";
import { Button } from "@context/ui/button";

export default { title: "Сценарии/Загрузка документов" } satisfies Meta;

const files: UploadReportItem[] = [
  { operation: "a", name: "Памятка.pdf", state: "accepted", message: "Принят" },
  {
    operation: "b",
    name: "Памятка.pdf",
    state: "failed",
    message: "Нет связи с сервером. Попробуйте ещё раз.",
    retryable: true,
  },
  {
    operation: "c",
    name: "Приложение с длинным названием к договору.pdf",
    state: "failed",
    message: "Файл больше 10 МБ.",
  },
];

function Batch() {
  const [rows, setRows] = useState(files);
  return (
    <div className="mx-auto w-full max-w-lg">
      {rows.length ? (
        <UploadReport
          rows={rows}
          busy={false}
          retry={(id) =>
            setRows(
              rows.map((row) =>
                row.operation === id ? { ...row, state: "accepted", message: "Принят" } : row,
              ),
            )
          }
          dismiss={() => setRows([])}
        />
      ) : (
        <Button onClick={() => setRows(files)}>Показать отчёт</Button>
      )}
    </div>
  );
}

export const UploadBatch: StoryObj = { name: "Повтор одного файла в пакете", render: () => <Batch /> };
