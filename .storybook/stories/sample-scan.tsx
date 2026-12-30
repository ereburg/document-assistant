import { pdfMatch } from "@context/core/pdf-match";
import { useEffect, useRef } from "react";
import { sample, turn, page as scan } from "./source-example";
// The catalog uses the bundled raster and real word boxes without loading a PDF worker.
export function SampleScan() {
  const layer = sample.pages[1].layer!;
  const ref = useRef<HTMLDivElement>(null);
  const hits = pdfMatch(
    layer.words.map(([word]) => word),
    turn.source.hit.quote,
  );
  useEffect(() => {
    const node = ref.current!;
    const container = node.closest<HTMLElement>(".sheet, .pdf-original")!;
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
