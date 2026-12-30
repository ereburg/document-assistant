import { Toolbar } from "@context/ui/workspace";
import { Progress } from "@context/ui/states";
import { Action, Button, IconAction } from "@context/ui/button";
import { AddIcon, CloseIcon, DownloadIcon } from "@context/ui/icons";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, CircleAlert, FileText, LockKeyhole, Quote, ScanLine } from "lucide-react";
import type { PageProgress } from "./pdf";
import { offlineTone, ready, unavailable, type Transfer } from "./use-offline";

function Illustration({ example, page }: { example?: () => void; page?: PageProgress }) {
  const paper = (
    <>
      <span className="dots" />
      <span className="stack" />
      <span className="book">
        <span className="pdfhead">
          <FileText />
          PDF
        </span>
        {[78, 97, 86, 54, 94, 83, 60].map((width) => (
          <span className="rule" style={{ width: width + "%" }} key={width} />
        ))}
        {page?.ocr !== undefined && <span className="laser" />}
      </span>
      <span className="ticket">
        {example ? (
          <>
            <Quote />
            <span>
              кабинет <strong>214</strong>
            </span>
            <sup aria-hidden="true">1</sup>
          </>
        ) : (
          <>
            <ScanLine />
            {page ? page.page + " / " + page.pages : "PDF"}
          </>
        )}
      </span>
    </>
  );
  return example ? (
    <Action className="scene" onClick={example}>
      <span className="sr-only">Открыть цитату из </span>
      {paper}
    </Action>
  ) : (
    <div className="scene scanning" aria-hidden="true">
      {paper}
    </div>
  );
}

export function Start({
  upload,
  example,
  quote = example,
}: {
  upload: () => void;
  example: () => void;
  quote?: () => void;
}) {
  return (
    <div className="intro">
      <Illustration example={quote} />
      <h1>Найдите ответ в PDF</h1>
      <p>
        Задайте вопрос и перейдите к&nbsp;точной цитате
        <br className="desk" /> в&nbsp;документе, даже если это скан.
      </p>
      <Toolbar className="actions" label="Начало работы">
        <Button className="primary" onClick={example}>
          Открыть пример
          <ArrowRight />
        </Button>
        <Button variant="outline" className="outline" onClick={upload}>
          <AddIcon />
          Добавить PDF
        </Button>
      </Toolbar>
      <div className="trust">
        <LockKeyhole />
        Без регистрации. Файлы остаются на устройстве.
      </div>
    </div>
  );
}

export function estimate(elapsed: number, fraction: number, idle = 0) {
  if (fraction >= 1) return "Завершаем…";
  if (idle >= 5000) return "Ждём данные…";
  if (elapsed < 1000 || fraction < 0.01) return "Оцениваем время…";
  const seconds = Math.ceil(((elapsed / 1000) * (1 - fraction)) / fraction);
  if (seconds < 5) return "Ещё несколько секунд";
  return seconds < 60 ? "Ещё около " + seconds + " с" : "Ещё около " + Math.round(seconds / 60) + " мин";
}

function TimeLeft({ started, fraction, updated }: { started: number; fraction: number; updated?: number }) {
  const [now, tick] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 500);
    return () => clearInterval(timer);
  }, []);
  return <span>{estimate(now - started, fraction, updated ? now - updated : 0)}</span>;
}

export type Job = { name: string; started: number; page?: PageProgress };

export function Processing({ job, cancel }: { job: Job; cancel: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);
  const { page, started, name } = job;
  const fraction = page ? (page.page - 1 + (page.ocr ?? 0)) / page.pages : 0;
  const percent = Math.floor(fraction * 100);
  return (
    <div className="intro">
      <Illustration page={page} />
      <h1 ref={heading} tabIndex={-1}>
        {page?.ocr !== undefined ? "Распознаём скан" : "Читаем PDF"}
      </h1>
      <p>Оставьте вкладку открытой до конца обработки.</p>
      <div className="meter">
        <div>
          <FileText />
          <span className="job-name" title={name}>
            {name}
          </span>
          <b>{percent}%</b>
        </div>
        <Progress className="job-progress" value={percent} aria-label="Обработка PDF" />
        <div className="labels">
          <span role="status">
            {page ? "Страница " + page.page + " из " + page.pages : "Открываем файл…"}
          </span>
          <TimeLeft started={started} fraction={fraction} />
        </div>
      </div>
      <Button variant="outline" className="outline stop" onClick={cancel}>
        Отменить обработку
      </Button>
    </div>
  );
}

const mb = new Intl.NumberFormat("ru", { maximumFractionDigits: 1 });
function size(bytes: number) {
  return bytes < 100000 ? Math.round(bytes / 1000) + " КБ" : mb.format(bytes / 1e6) + " МБ";
}

export function percentOf({ loaded, total }: Transfer) {
  return Math.floor((100 * loaded) / total);
}

export function Preparation({
  status,
  transfer,
  close,
  retry,
  pending,
  continueOnline,
}: {
  status: string;
  transfer?: Transfer;
  close?: () => void;
  retry?: () => void;
  pending?: boolean;
  continueOnline?: () => void;
}) {
  const tone = offlineTone(status, transfer);
  const prompt = tone === "info";
  const failed = tone === "error";
  const title = prompt
    ? pending
      ? "Подготовить чтение PDF?"
      : "Работать без интернета?"
    : failed
      ? status
      : status === ready
        ? "Обновление ресурсов"
        : "Подготовка к работе без сети";
  return (
    <div className="prepare" data-kui-panel="" data-tone={tone} role="region" aria-label={title}>
      <div>
        {failed ? <CircleAlert aria-hidden /> : <DownloadIcon aria-hidden />}
        <strong
          role={failed ? "alert" : "status"}
          data-kui-initial={close ? "" : undefined}
          tabIndex={close ? -1 : undefined}
        >
          {title}
        </strong>
        {close && !(pending && !failed && !prompt) && (
          <IconAction label={prompt || failed ? "Закрыть" : "Свернуть уведомление"} onClick={close}>
            <CloseIcon />
          </IconAction>
        )}
      </div>
      {prompt ? (
        <>
          <p>
            Браузер скачает около 16 МБ для чтения PDF и распознавания сканов на русском и английском. Файлы
            сохранятся на устройстве для работы без сети.
          </p>
          <p>
            {pending
              ? "После загрузки начнём обработку. Ваш PDF останется на устройстве."
              : "Встроенный пример можно открыть без этого пакета."}
          </p>
          <div className="actions">
            <Action onClick={close}>{pending ? "Отмена" : "Позже"}</Action>
            <Button className="primary" onClick={retry}>
              Скачать · ≈16 МБ
            </Button>
          </div>
        </>
      ) : failed ? (
        <>
          <p>
            {status === unavailable
              ? "Для работы без сети нужен браузер с поддержкой офлайн-режима."
              : "Проверьте интернет и свободное место в браузере. Для работы без сети нужны все файлы."}
          </p>
          {continueOnline && (
            <p>
              Можно скачать только нужные для обработки файлы (до 16 МБ). Ваш PDF останется на устройстве.
            </p>
          )}
          {continueOnline && (
            <Button variant="outline" className="outline" onClick={continueOnline}>
              Обработать без офлайн-режима
            </Button>
          )}
          {retry && (
            <Button variant="outline" className="outline" onClick={retry}>
              Повторить загрузку
            </Button>
          )}
        </>
      ) : transfer ? (
        <>
          <p>
            Скачиваем файлы для чтения PDF и распознавания сканов на русском и английском. Оставьте вкладку
            открытой.{" "}
            {pending ? "Затем обработаем ваш PDF." : close && "Можно свернуть окно и открыть пример."}
          </p>
          <Progress className="job-progress" value={percentOf(transfer)} aria-label="Загрузка ресурсов" />
          <div className="labels">
            <span>
              {percentOf(transfer)}% · {size(transfer.loaded)} из {size(transfer.total)}
            </span>
            <TimeLeft
              updated={transfer.updated}
              started={transfer.started}
              fraction={transfer.loaded / transfer.total}
            />
          </div>
        </>
      ) : (
        <p>Проверяем файлы для чтения PDF и распознавания сканов. Пожалуйста, не закрывайте вкладку.</p>
      )}
      {pending && !prompt && !failed && (
        <Button variant="outline" className="outline" onClick={close}>
          Отменить добавление PDF
        </Button>
      )}
    </div>
  );
}
