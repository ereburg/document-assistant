import { useState } from "react";
import type { OcrLayer } from "@context/core/ocr";
import { Message, Modal } from "../../apps/browser/controls";
import type { Source } from "../../apps/browser/reader";
import type { SourceOptions } from "../../apps/browser/sources";
import type { DocumentItem, Hit } from "../../apps/browser/model";
import { scanThumbnail } from "../../apps/browser/thumbnail";
import scan from "../../eval/demo/results.json";

export const page = new URL("./patient.png", import.meta.url).href;
export const sample = {
  id: "scan",
  file: new File([], "Памятка пациента.pdf", { type: "application/pdf" }),
  pages: [{ text: scan.pages[0].text }, { text: scan.pages[1].text, layer: scan.layer as OcrLayer }],
  prompt: "Где получить результаты анализов?",
};
export const turn = {
  question: sample.prompt,
  source: {
    id: sample.id,
    hit: { page: 2, quote: "Результаты анализов выдают в кабинете 214 на втором этаже.", score: 2 },
  },
};

export async function thumbnail(doc: DocumentItem, hit: Hit) {
  if (doc.id !== sample.id || hit.page !== 2) return;
  const image = new Image();
  image.src = page;
  await image.decode();
  return scanThumbnail(image, scan.layer as OcrLayer, hit.quote);
}

const others = [
  ["receipt", "Квитанция.pdf", "Итого к оплате — 3 480 ₽."],
  ["rental", "Договор аренды.pdf", "Договор действует до 15 октября 2027 года."],
].map(([id, name, text]) => ({ id, file: new File([], name), pages: [{ text }] }));
const citations = others.map(({ id, pages }) => ({ id, hit: { quote: pages[0].text, page: 1, score: 1 } }));

export function SourceExample({
  variant,
  multiple = false,
  long = false,
}: {
  variant?: SourceOptions["variant"];
  multiple?: boolean;
  long?: boolean;
}) {
  const [selected, select] = useState<Source>();
  const example = long
    ? {
        ...sample,
        file: new File(
          [],
          "Памятка_для_пациента_лабораторная_диагностика_и_выдача_результатов_исследований_2027.pdf",
        ),
      }
    : sample;
  return (
    <>
      <Message
        variant={variant}
        turn={
          multiple
            ? {
                question: "Обзор документов",
                source: citations[0],
                additionalSources: [citations[1], turn.source],
              }
            : turn
        }
        documents={[example, ...others]}
        thumbnail={thumbnail}
        open={select}
      />
      {selected && (
        <Modal name="Источник" close={() => select(undefined)}>
          <h3>{selected.doc.file.name}</h3>
          <small>Страница {selected.hit?.page}</small>
          {selected.doc.id === sample.id ? (
            <div
              role="img"
              aria-label={turn.source.hit.quote}
              style={{
                aspectRatio: "3/4",
                background: "url(" + page + ") center/contain no-repeat",
                marginBlock: 12,
              }}
            />
          ) : (
            <p style={{ marginBlock: 16 }}>{selected.hit?.quote}</p>
          )}
          <button onClick={() => select(undefined)}>Вернуться к ответу</button>
        </Modal>
      )}
    </>
  );
}
