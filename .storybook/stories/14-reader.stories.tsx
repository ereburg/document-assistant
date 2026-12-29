import { pdfMatch } from "@context/core/pdf-match";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { ReaderView } from "../../apps/browser/reader-view";
import { sample, turn, page as scan } from "./source-example";
import "../../apps/browser/workspace.css";

export default {
  title: "Компоненты/Чтение сканов",
  decorators: [
    (Story, context) => (
      <div
        className={context.globals.theme === "dark" ? "web frame dark" : "web frame"}
        style={{ height: "min(720px, 85dvh)" }}
      >
        <Story />
      </div>
    ),
  ],
} satisfies Meta;

function watch(callback: () => void) {
  const size = matchMedia("(max-width:900px)");
  size.addEventListener("change", callback);
  return () => size.removeEventListener("change", callback);
}

// The catalog uses the bundled raster and real word boxes without loading a PDF worker.
function SampleScan() {
  const layer = sample.pages[1].layer!;
  const ref = useRef<HTMLDivElement>(null);
  const hits = pdfMatch(
    layer.words.map(([word]) => word),
    turn.source.hit.quote,
  );
  useEffect(() => {
    const node = ref.current!;
    const container = node.closest<HTMLElement>(".sheet")!;
    const mark = node.querySelector("span");
    if (!mark) return;
    const observer = new ResizeObserver(() => {
      if (!node.clientWidth) return;
      container.scrollTop +=
        mark.getBoundingClientRect().top - container.getBoundingClientRect().top - container.clientHeight / 2;
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={ref} style={{ position: "relative" }}>
      {/* oxlint-disable-next-line next/no-img-element -- Static Storybook has no Next.js image server. */}
      <img alt="Памятка пациента" src={scan} style={{ width: "100%", display: "block" }} />
      {hits.map(({ index }) => {
        const [, x, y, w, h] = layer.words[index];
        return (
          <span
            aria-hidden="true"
            key={index}
            style={{
              position: "absolute",
              background: "#b1f578",
              mixBlendMode: "multiply",
              left: (100 * x) / layer.width + "%",
              top: (100 * (y - h * 0.12)) / layer.height + "%",
              width: (100 * w) / layer.width + "%",
              height: (125 * h) / layer.height + "%",
            }}
          />
        );
      })}
    </div>
  );
}

function Example({ mode, empty = false }: { mode: "original" | "text" | "compare"; empty?: boolean }) {
  const small = useSyncExternalStore(watch, () => matchMedia("(max-width:900px)").matches);
  const [wide, toggle] = useState(true);
  const [closed, close] = useState(false);
  const doc = empty
    ? { ...sample, pages: [{ text: "", layer: { width: 100, height: 140, words: [] } }] }
    : sample;
  if (closed)
    return (
      <button style={{ margin: "auto" }} onClick={() => close(false)}>
        Открыть документ
      </button>
    );
  return (
    <div className={wide ? "wide web" : "web"} style={{ display: "flex", width: "100%" }}>
      <ReaderView
        doc={doc}
        hit={empty ? undefined : turn.source.hit}
        small={small}
        wide={wide}
        expand={() => toggle(!wide)}
        close={() => close(true)}
        initialMode={mode}
        renderPage={({ page, zoom, rotation }) => (
          <div
            style={{
              width: zoom + "%",
              transform: "rotate(" + rotation + "deg)",
              background: "white",
              color: "#141715",
              minHeight: empty ? 420 : undefined,
            }}
          >
            {page === 2 ? (
              <SampleScan />
            ) : (
              <div style={{ whiteSpace: "pre-wrap", padding: "7%" }}>{doc.pages[page - 1].text}</div>
            )}
          </div>
        )}
      />
    </div>
  );
}
export const ScanOriginal: StoryObj = {
  name: "Оригинал · PDF со сканом",
  render: () => <Example mode="original" />,
};
export const ScanTranscript: StoryObj = { name: "Текст OCR · цитата", render: () => <Example mode="text" /> };
export const ScanComparison: StoryObj = {
  name: "Сверка с оригиналом",
  render: () => <Example mode="compare" />,
};
export const ScanEmpty: StoryObj = {
  name: "Текст не распознан",
  render: () => <Example mode="text" empty />,
};
