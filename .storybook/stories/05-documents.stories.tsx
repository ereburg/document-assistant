import { useEffect, useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { DocumentStatus, DocumentProgress } from "@/features/document-controls/ui/document-status";
import { DocumentActions } from "@/features/document-controls/ui/document-actions";
import { UploadBusy } from "@/features/upload-document/ui/upload-busy";
import {
  beginUpload,
  finishUpload,
  setUploadProgress,
} from "@/features/upload-document/model/upload-session";
import { Button } from "@/shared/ui/context/button";
import type { DocumentState } from "@/entities/document";

const file: DocumentState = {
  id: "catalog-file",
  title: "Памятка пациента.pdf",
  status: "ready",
  error: null,
  processedChunks: 16,
  totalChunks: 40,
};
export default { title: "Сценарии/Документы" } satisfies Meta;
type Story = StoryObj;
function UploadSample({ percent }: { percent: number }) {
  useEffect(() => {
    beginUpload(file.title);
    setUploadProgress(percent / 100);
    return finishUpload;
  }, [percent]);
  return (
    <div className="catalog-stack">
      <UploadBusy showProgress />
      <p className="catalog-note">Измените процент загрузки в Controls. Файл остаётся в браузере.</p>
    </div>
  );
}
export const Upload: StoryObj<{ percent: number }> = {
  name: "Загрузка файла",
  args: { percent: 42 },
  argTypes: { percent: { control: { type: "range", min: 0, max: 100 } } },
  render: (args) => <UploadSample {...args} />,
};
export const Pipeline: Story = {
  name: "От очереди до индексации",
  render: () => (
    <div className="catalog-stack">
      {(["queued", "parsing", "embedding", "ready", "failed"] as const).map((status) => {
        const row = {
          ...file,
          status,
          pageCount: 2,
          originalPdf: true,
          demo: true,
          error: status === "failed" ? "Не удалось прочитать файл" : null,
        };
        return (
          <div key={status} className="catalog-panel catalog-stack">
            <div className="catalog-row">
              <strong>{row.title}</strong>
              <DocumentStatus row={row} />
            </div>
            <DocumentProgress row={row} refresh={() => {}} />
          </div>
        );
      })}
    </div>
  ),
};
function FileActions() {
  const [removed, set] = useState(false);
  return removed ? (
    <div className="catalog-row">
      <span role="status">Выбрано удаление</span>
      <Button onClick={() => set(false)}>Сбросить</Button>
    </div>
  ) : (
    <div className="catalog-panel catalog-file">
      <strong>{file.title}</strong>
      <DocumentActions row={file} remove={() => set(true)} />
    </div>
  );
}
export const Actions: Story = { name: "Меню файла", render: () => <FileActions /> };
