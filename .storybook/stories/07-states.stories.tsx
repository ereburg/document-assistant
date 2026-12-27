import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { Files } from "lucide-react";
import { Empty, EmptyHeader, EmptyTitle, EmptyMedia, EmptyDescription } from "@/shared/ui/context/empty";
import { Skeleton } from "@/shared/ui/context/skeleton";
import { Spinner } from "@/shared/ui/context/spinner";
import { ResourceError } from "@/shared/ui/context/resource-error";
import { DocumentStatus } from "@/features/document-controls/ui/document-status";
export default { title: "Состояния/Библиотека" } satisfies Meta;
type Story = StoryObj;
export const Blank: Story = {
  name: "Пока нет документов",
  render: () => (
    <Empty>
      <EmptyHeader>
        <EmptyMedia>
          <Files />
        </EmptyMedia>
        <EmptyTitle>Добавьте первый документ</EmptyTitle>
        <EmptyDescription>Подойдут PDF, DOCX и Markdown до 10 МБ.</EmptyDescription>
      </EmptyHeader>
    </Empty>
  ),
};
export const Loading: Story = {
  name: "Получение списка",
  render: () => (
    <div className="catalog-stack">
      <div className="catalog-row">
        <Spinner />
        Загружаем документы…
      </div>
      {[95, 75, 90].map((width) => (
        <Skeleton key={width} className="catalog-skeleton" style={{ width: width + "%" }} />
      ))}
    </div>
  ),
};
function Retry() {
  const [ok, set] = useState(false);
  return ok ? (
    <p role="status">Список обновлён</p>
  ) : (
    <ResourceError message="Не удалось загрузить документы." retry={() => set(true)} />
  );
}
export const Offline: Story = { name: "Ошибка и повтор", render: () => <Retry /> };
export const LongName: Story = {
  name: "Длинное имя файла",
  render: () => (
    <div className="catalog-panel catalog-stack">
      <strong>
        Регламент_оказания_медицинских_услуг_и_предварительной_записи_на_следующий_календарный_год.pdf
      </strong>
      <DocumentStatus
        row={{
          id: "demo",
          title: "Регламент",
          status: "ready",
          error: null,
          totalChunks: 8,
          processedChunks: 8,
        }}
      />
    </div>
  ),
};
