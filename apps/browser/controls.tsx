import type { Space } from "./spaces";
import { Folder, BookOpen, RotateCcw } from "lucide-react";
import { Choices, Sources, type SourceOptions } from "./sources";
import { useLayoutEffect, useState, type ReactNode, useEffect, useRef } from "react";
import {
  ArrowRight,
  Pencil,
  ListFilter,
  Plus,
  ArrowUpRight,
  FileText,
  ShieldCheck,
  Copy,
  CheckCheck,
  Trash2,
  ChevronRight,
  Search,
  LoaderCircle,
  Download,
} from "lucide-react";
import { Button } from "@context/ui/button";
import type { Citation, DocumentItem, Turn } from "./model";
import type { Source } from "./reader";

export function MessageHeading({ question }: { question: string }) {
  return (
    <>
      <div className="bubble">{question}</div>
      <div className="author">
        <span aria-hidden="true" className="logo" />
        Контекст
      </div>
    </>
  );
}

export function Message({
  turn,
  doc,
  documents,
  open,
  thumbnail,
  identifyExamples,
  variant,
  choose,
  revise,
}: SourceOptions & {
  choose?: (citation?: Citation) => void;
  revise?: () => void;
  documents?: DocumentItem[];
  turn: Turn;
  doc?: DocumentItem;
  open: (s: Source, trigger?: HTMLElement) => void;
}) {
  const [copied, copy] = useState("");
  const message = useRef<HTMLDivElement>(null);
  const refocus = useRef(false);
  useLayoutEffect(() => {
    if (!refocus.current) return;
    refocus.current = false;
    const target = message.current?.querySelector<HTMLButtonElement>(turn.source ? ".quote" : ".pick");
    target?.focus({ preventScroll: true });
    message.current?.scrollIntoView({ block: "nearest" });
  }, [turn]);
  function select(citation?: Citation) {
    refocus.current = true;
    copy("");
    choose?.(citation);
  }
  const options =
    !turn.source &&
    turn.choices?.flatMap((citation) => {
      const file = documents?.find((d) => d.id === citation.id);
      return file ? [{ doc: file, citation }] : [];
    });
  const searched = documents?.find((d) => d.id === turn.searchedIn);

  const sources = [turn.source, ...(turn.additionalSources ?? [])].flatMap((source) => {
    if (!source) return [];
    const file = documents?.find((d) => d.id === source.id) ?? (doc?.id === source.id ? doc : undefined);
    return file ? [{ doc: file, hit: source.hit }] : [];
  });
  useEffect(() => {
    if (copied) {
      const timer = setTimeout(() => copy(""), 2000);
      return () => clearTimeout(timer);
    }
  }, [copied]);
  return (
    <div className="message" ref={message}>
      <MessageHeading question={turn.question} />
      {turn.examplesRemoved && (
        <p className="legacy-note">После сброса примеров здесь остались только совпадения из ваших PDF.</p>
      )}
      {options && options.length ? (
        <Choices identifyExamples={identifyExamples} items={options} open={open} choose={select} />
      ) : sources.length ? (
        <>
          <Sources
            key={sources[0].doc.id + ":" + sources[0].hit.page + ":" + sources[0].hit.quote}
            sources={sources}
            open={open}
            variant={variant}
            identifyExamples={identifyExamples}
            thumbnail={thumbnail}
          />
          {turn.choices && (
            <button className="choice-action" onClick={() => select()}>
              <ListFilter />
              Все варианты · {turn.choices.length}
            </button>
          )}
          <button
            className="hint"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(sources.map((s) => s.hit.quote).join("\n"));
                copy("Скопировано");
              } catch {
                copy("Скопируйте текст вручную");
              }
            }}
          >
            {copied ? <CheckCheck /> : <Copy />}
            {copied || "Копировать"}
          </button>
        </>
      ) : (
        <div className="no-match">
          <div className="answer">Совпадений не найдено.</div>
          <p>
            {searched
              ? "В файле «" +
                searched.file.name +
                "» не нашлось подтверждения. Выберите другой документ или измените вопрос."
              : "Попробуйте слова из документа или уточните, что именно нужно найти."}
          </p>
          {revise && (
            <button className="choice-action" onClick={revise}>
              <Pencil />
              Изменить вопрос
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function SpaceSwitch({ space, change }: { space: Space; change: (value: Space) => void }) {
  return (
    <div className="segments spaces" role="group" aria-label="Раздел библиотеки">
      <button aria-pressed={space === "personal"} onClick={() => change("personal")}>
        <Folder />
        Свои PDF
      </button>
      <button aria-pressed={space === "examples"} onClick={() => change("examples")}>
        <BookOpen />
        Примеры
      </button>
    </div>
  );
}

export function Documents({
  space,
  change,
  reset,
  files,
  upload,
  open,
  remove,
  example,
}: {
  space: Space;
  change?: (space: Space) => void;
  reset: () => void;
  files: DocumentItem[];
  upload: () => void;
  open: (s: Source, trigger?: HTMLElement) => void;
  remove: (doc: DocumentItem) => void;
  example: () => void;
}) {
  const [filter, search] = useState("");
  const samples = space === "examples";
  const rows = files.filter((d) => d.file.name.toLowerCase().includes(filter.toLowerCase().trim()));
  return (
    <div className="inner">
      {change && <SpaceSwitch space={space} change={change} />}
      <div className="row">
        <h2>{samples ? "Примеры" : "Мои документы"}</h2>
        <Button className="primary" onClick={samples ? example : upload}>
          {samples ? (
            <>
              <BookOpen />
              Выбрать пример
            </>
          ) : (
            <>
              <Plus />
              Добавить PDF
            </>
          )}
        </Button>
      </div>
      <p>
        {samples
          ? "Вопросы и поиск только по примерам. Ваши PDF хранятся отдельно."
          : "Файлы остаются в этом браузере. Примеры в поиск не входят."}
      </p>
      {files.length > 0 && (
        <div className="search">
          <Search />
          <input
            aria-label="Поиск документов"
            placeholder="Найти по названию"
            value={filter}
            onChange={(e) => search(e.target.value)}
          />
        </div>
      )}
      {rows.map((d) => (
        <div className="row item" key={d.id}>
          <button className="file" onClick={(e) => open({ doc: d }, e.currentTarget)}>
            <span className="tile">
              <FileText />
            </span>
            <span>
              {d.file.name}
              <small>
                {d.prompt ? "Пример · " : "На устройстве · "}
                {d.pages.some((p) => p.layer)
                  ? "Скан"
                  : d.file.type === "text/markdown"
                    ? "Markdown"
                    : "PDF"}{" "}
                · {d.pages.length} стр.
              </small>
            </span>
            <ChevronRight />
          </button>
          {!d.prompt && (
            <button className="icon" aria-label={"Удалить " + d.file.name} onClick={() => remove(d)}>
              <Trash2 />
            </button>
          )}
        </div>
      ))}
      {!rows.length && (
        <p>
          {files.length
            ? "Документов не найдено"
            : samples
              ? "Выберите вопрос, чтобы открыть первый пример."
              : "Добавьте PDF, чтобы задать первый вопрос."}
        </p>
      )}
      {samples && files.length > 0 && (
        <button className="reset-examples" onClick={reset}>
          <RotateCcw />
          Сбросить примеры
        </button>
      )}
      {!samples && (
        <button onClick={example}>
          Открыть пример
          <ArrowUpRight />
        </button>
      )}
    </div>
  );
}

import { idle, ready, noSpace, type Transfer } from "./use-offline";
import { Preparation } from "./welcome";
export { ready };
export function Availability({ status }: { status: string }) {
  const done = status === ready;
  return (
    <div className="safe" role="status">
      {done ? <ShieldCheck /> : status === idle ? <Download /> : <LoaderCircle />}
      <div>
        {status}
        <small>
          {done
            ? "Просмотр PDF и распознавание на русском и английском языках доступны офлайн."
            : status === noSpace
              ? "Освободите место на устройстве и повторите загрузку."
              : "Для загрузки ресурсов требуется подключение к сети."}
        </small>
      </div>
    </div>
  );
}
export function Archive({
  status,
  transfer,
  missing,
  resourceBytes,
  version,
  update,
  retry,
  bytes,
  clear,
  children,
  temporary,
}: {
  status: string;
  transfer?: Transfer;
  missing: string[];
  resourceBytes: number;
  version: string;
  update: string;
  retry?: () => void;
  bytes: number;
  clear: () => void;
  children: ReactNode;
  temporary: boolean;
}) {
  const languages = [
    missing.includes("ocr/rus.traineddata.gz") && "русский",
    missing.includes("ocr/eng.traineddata.gz") && "английский",
  ].filter(Boolean);
  const resources = status === ready ? resourceBytes : 0;
  const size = (n: number) =>
    new Intl.NumberFormat("ru", { maximumFractionDigits: 1 }).format(n / 1e6) + " МБ";
  return (
    <div className="inner archive">
      <h2>На этом устройстве</h2>
      <p>
        {temporary ? "Данные доступны только до закрытия вкладки." : "Данные доступны в текущем браузере."}
      </p>
      {transfer ? <Preparation status={status} transfer={transfer} /> : <Availability status={status} />}
      <div className="offline-tools">
        <div>
          <strong>Распознавание · русский и английский</strong>
          <small>
            {status === ready
              ? "Оба языка и движок проверены"
              : languages.length
                ? "Восстановите языки · " + languages.join(", ")
                : "Языки входят в офлайн-пакет"}
            {version && " · " + version.slice(0, 8)}
          </small>
        </div>
        {retry && (
          <Button onClick={retry}>
            {status === ready ? "Проверить ресурсы" : status === idle ? "Подготовить" : "Повторить загрузку"}
          </Button>
        )}
      </div>
      {update && <p role="status">{update}</p>}
      <h3>Примерно {size(bytes + resources)}</h3>
      <div className="bar">
        <div style={{ width: (100 * bytes) / (bytes + resources || 1) + "%" }} />
      </div>
      <div className="line">
        <i />
        Документы и диалоги<span>{size(bytes)}</span>
      </div>
      <div className="line">
        <i />
        Ресурсы приложения<span>{resources ? size(resources) : "—"}</span>
      </div>
      {children}
      <hr />
      <p>Очистка данных сайта в браузере удалит файлы и историю. Сохраните оригиналы отдельно.</p>
      <button className="danger" disabled={!bytes} onClick={clear}>
        <Trash2 />
        Удалить документы и диалоги
      </button>
    </div>
  );
}

export function Modal({
  close,
  children,
  name,
  kind = "",
}: {
  close: () => void;
  children: ReactNode;
  name: string;
  kind?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    // Start at the explanation, leaving the first Tab for the close action.
    dialog.querySelector<HTMLElement>(".prepare strong[tabindex]")?.focus({ preventScroll: true });
    return () => dialog.close();
  }, []);
  return (
    <dialog
      className={kind}
      aria-label={name}
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div>{children}</div>
    </dialog>
  );
}

export function Coach({ step, next, close }: { step: number; next: () => void; close: () => void }) {
  useLayoutEffect(() => {
    const dialog = document.querySelector<HTMLDialogElement>(".coach");
    const target = document.querySelector([".web .actions", ".web form", ".web .quote"][step - 1]);
    if (!dialog || !target) return;
    function position() {
      const box = target!.getBoundingClientRect();
      const w = dialog!.offsetWidth,
        h = dialog!.offsetHeight;
      const x = Math.max(10, Math.min(innerWidth - w - 10, box.left + (box.width - w) / 2));
      const above = box.top - h - 22;
      const y = above > 10 ? above : Math.min(innerHeight - h - 10, box.bottom + 22);
      dialog!.style.setProperty("--coach-left", x + "px");
      dialog!.style.setProperty("--coach-top", Math.max(10, y) + "px");
    }
    const observer = new ResizeObserver(position);
    observer.observe(dialog);
    observer.observe(target);
    window.addEventListener("resize", position);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", position);
    };
  }, [step]);
  return (
    <Modal name="Как работает поиск" close={close} kind={"coach step" + step}>
      <small>Шаг {step} из 3</small>
      <h3>{["Откройте пример", "Задайте вопрос", "Сверьте с оригиналом"][step - 1]}</h3>
      <p>
        {
          [
            "Покажем поиск на примере памятки. Свой PDF можно добавить позже.",
            "Введите слова из документа. Поиск найдёт подходящую строку.",
            "Нажмите на номер цитаты. Откроется страница с выделенным ответом.",
          ][step - 1]
        }
      </p>
      <div className="row">
        <button onClick={close}>Пропустить</button>
        <Button className="primary" onClick={next}>
          {step === 3 ? "Открыть цитату" : "Далее"}
          <ArrowRight />
        </Button>
      </div>
    </Modal>
  );
}
