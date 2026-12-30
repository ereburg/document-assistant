import { useId } from "react";
import { ReaderModes, PageText } from "@context/ui/reader";
import { tabPanel } from "@context/ui/states";
import { usePageView } from "@/features/read-pdf/ui/pdf-page";
import { SampleScan } from "./sample-scan";
import { sample, turn } from "./source-example";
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

function ServerScan() {
  const panel = useId();
  const view = usePageView(true, () => {});
  return (
    <section className="pdf-view" style={{ height: "min(75dvh,640px)", width: "min(100%,960px)" }}>
      <ReaderModes id={panel} mode={view.mode} small={!view.large} scanned change={view.change} />
      <div {...tabPanel(panel, view.mode)} className="pdf-panels" data-mode={view.mode}>
        {view.mode !== "text" && (
          <div className="pdf-original" tabIndex={0} role="region" aria-label="Страница PDF 2">
            <SampleScan />
          </div>
        )}
        {view.mode !== "original" && (
          <PageText text={sample.pages[1].text} quote={turn.source.hit.quote} page={2} ocr />
        )}
      </div>
    </section>
  );
}

export const ServerOcr: Story = { name: "Server · сверка скана и текста", render: () => <ServerScan /> };
