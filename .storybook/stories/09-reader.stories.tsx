import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { ReaderTools } from "@/features/read-pdf/ui/reader-tools";

export default { title: "Сценарии/Просмотр документа" } satisfies Meta;
type Story = StoryObj;

function Example({
  source = false,
  loading = false,
  pdf = true,
}: {
  source?: boolean;
  loading?: boolean;
  pdf?: boolean;
}) {
  const [position, setPage] = useState(source ? 2 : 1);
  const [zoom, setZoom] = useState(100);
  return (
    <div className="catalog-stack">
      <ReaderTools
        surface={source ? "source" : "document"}
        position={position}
        numbered={pdf}
        original={pdf}
        count={loading ? undefined : 2}
        zoom={zoom}
        onZoom={setZoom}
        onGo={setPage}
      />
      {loading ? (
        <p role="status">Загружаем документ…</p>
      ) : (
        <p style={{ fontSize: zoom + "%" }}>
          {position === 1 ? (
            "Памятка пациента"
          ) : (
            <>
              Результаты выдаются в <mark>кабинете 214</mark>.
            </>
          )}
        </p>
      )}
    </div>
  );
}
export const SourcePage: Story = { name: "Цитата на последней странице", render: () => <Example source /> };
export const DocumentPage: Story = { name: "Начало документа", render: () => <Example /> };
export const SourceLoading: Story = {
  name: "Число страниц пока неизвестно",
  render: () => <Example source loading />,
};
export const FragmentPage: Story = { name: "Фрагменты без страниц", render: () => <Example pdf={false} /> };
