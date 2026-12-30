import { SampleScan } from "./sample-scan";
import { useState, useSyncExternalStore } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { ReaderView } from "../../apps/browser/reader-view";
import { sample, turn } from "./source-example";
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
