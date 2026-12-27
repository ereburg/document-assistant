import { useState } from "react";
import Image from "next/image";
import { ArrowUpRight, CircleHelp, FileText, ScanText } from "lucide-react";
import { demoExamples } from "@/shared/config/demo-examples";
import { Button } from "@/shared/ui/button";
import { Mark } from "@/shared/ui/context/brand";
import { Overlay } from "./overlay";

function Citation({ scan, scanUrl }: { scan: boolean; scanUrl: string }) {
  return (
    <Overlay
      source
      title={scan ? "Памятка пациента" : "Тарифы клиники"}
      trigger={
        <Button className="entry-cite" variant="secondary">
          {scan ? <ScanText /> : <FileText />}
          {scan ? "Памятка пациента · стр. 2" : "Тарифы · Приёмы"}
          <ArrowUpRight />
        </Button>
      }
    >
      {scan ? (
        <>
          <p>Скан PDF · Страница 2 из 2</p>
          <div className="entry-page">
            <Image
              src={scanUrl}
              width={1035}
              height={1380}
              unoptimized
              alt="Памятка пациента. Результаты анализов выдают в кабинете 214 на втором этаже."
            />
          </div>
        </>
      ) : (
        <article className="entry-price">
          <p>Тарифы сети клиник «Северная»</p>
          <h3>Приёмы</h3>
          <p>Терапевт, первичный приём — 2 400 ₽.</p>
          <p>Терапевт, повторный приём — 1 900 ₽.</p>
          <p>
            <mark>Приём невролога — 3 100 ₽.</mark>
          </p>
          <p>Выезд врача на дом в пределах МКАД — 5 500 ₽.</p>
          <small>Цены вымышленные, редакция для демо.</small>
        </article>
      )}
    </Overlay>
  );
}

function Preview({ index, scanUrl }: { index: number; scanUrl: string }) {
  const [settled, settle] = useState(false);
  const item = demoExamples[index];
  const scan = index === 0;
  const missing = item.missing;
  return (
    <div
      className="entry-sample"
      data-settled={settled}
      onPointerEnter={() => settle(true)}
      onFocusCapture={() => settle(true)}
    >
      <div className="entry-paper back" aria-hidden="true" />
      <div className="entry-paper" aria-hidden="true">
        <div className="entry-paper-head">
          <span>СЕВЕРНАЯ</span>
          {scan ? "2 / 2" : missing ? "6 файлов" : "MD"}
        </div>
        <div className="entry-paper-title">
          {scan ? "Памятка пациента" : missing ? "Документы клиники" : "Тарифы клиники"}
        </div>
        <div className="entry-lines">
          <i />
          <i />
          <i />
        </div>
        <b>{scan ? "02. Выдача результатов" : missing ? "Поиск по документам" : "Приёмы"}</b>
        {missing ? (
          <div className="entry-missing">
            <CircleHelp />
            Номер не найден
          </div>
        ) : scan ? (
          <>
            Результаты анализов выдают
            <br />
            <mark>в кабинете 214 на втором этаже.</mark>
          </>
        ) : (
          <>
            Терапевт, повторный приём — 1 900 ₽.
            <br />
            <mark>Приём невролога — 3 100 ₽.</mark>
          </>
        )}
        <div className="entry-lines">
          <i />
          <i />
        </div>
      </div>
      <div className="entry-question">{item.question}</div>
      {!missing && (
        <svg
          aria-hidden="true"
          className="entry-thread"
          viewBox="0 0 151 169"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.3"
          strokeLinecap="round"
        >
          <path d="M9 151 Q133 151 112 71 Q104 36 61 19" strokeDasharray="4 6" />
          <path d="M69 34L56 17L80 12" strokeLinejoin="round" />
        </svg>
      )}
      <div className="entry-response">
        <div>
          <Mark />
          Контекст
        </div>
        <strong>
          {scan
            ? "В кабинете 214 на втором этаже."
            : missing
              ? "В документах нет номера телефона регистратуры."
              : "Приём невролога стоит 3 100 ₽."}
        </strong>
        {!missing && <Citation scan={scan} scanUrl={scanUrl} />}
      </div>
    </div>
  );
}

export function ExamplePreview({ scanUrl = "/login/demo-scan.png" }: { scanUrl?: string }) {
  const [index, select] = useState(0);
  return (
    <section className="entry-scene" aria-label="Примеры ответов">
      <div className="entry-stage" aria-live="polite" aria-atomic="true">
        <Preview scanUrl={scanUrl} key={index} index={index} />
      </div>
      <div className="entry-options" role="group" aria-label="Выберите пример">
        {demoExamples.map(({ Icon, label }, i) => (
          <Button
            type="button"
            key={label}
            variant="ghost"
            aria-pressed={index === i}
            onClick={() => select(i)}
          >
            <Icon />
            {label}
          </Button>
        ))}
      </div>
    </section>
  );
}
