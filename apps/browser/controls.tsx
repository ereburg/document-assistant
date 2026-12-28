import { useLayoutEffect, useState, type ReactNode, useEffect, useRef } from "react";
import {
  ArrowRight,
  Plus,
  ArrowUpRight,
  HelpCircle,
  FileText,
  ShieldCheck,
  Copy,
  CheckCheck,
  Trash2,
  ChevronRight,
  Search,
  LoaderCircle,
} from "lucide-react";
import { Button } from "@context/ui/button";
import type { DocumentItem, Turn } from "./model";
import type { Source } from "./reader";

export function Start({
  upload,
  example,
  tour,
}: {
  upload: () => void;
  example: () => void;
  tour: () => void;
}) {
  return (
    <div className="intro">
      <div className="art" aria-hidden="true">
        <div />
        <div />
        <div>
          <FileText />
          <hr />
          <hr />
          <hr />
        </div>
        <em>
          <ShieldCheck />
        </em>
      </div>
      <h1>Спросите свои документы</h1>
      <p>
        Откройте PDF и найдите ответ с цитатой.
        <br />
        Файлы остаются в этом браузере.
      </p>
      <div className="actions">
        <Button className="primary" onClick={upload}>
          <Plus />
          Добавить PDF
        </Button>
        <Button variant="outline" className="outline" onClick={example}>
          Открыть пример
          <ArrowUpRight />
        </Button>
      </div>
      <button className="hint" onClick={tour}>
        <HelpCircle />
        Как работает поиск
      </button>
    </div>
  );
}

export function Message({
  turn,
  doc,
  documents,
  open,
}: {
  documents?: DocumentItem[];
  turn: Turn;
  doc?: DocumentItem;
  open: (s: Source) => void;
}) {
  const [copied, copy] = useState("");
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
    <div className="message">
      <div className="bubble">{turn.question}</div>
      <div className="author">
        <span aria-hidden="true" className="logo" />
        Контекст
      </div>
      <div className="answer">
        {sources.length
          ? sources.map((source, i) => (
              <div key={i}>
                {source.hit.quote}{" "}
                <button className="cite" aria-label={"Цитата " + (i + 1)} onClick={() => open(source)}>
                  {i + 1}
                </button>
              </div>
            ))
          : "Совпадений не найдено. Попробуйте другие слова."}
      </div>
      {sources.length > 0 && (
        <>
          {sources.some(({ doc, hit }) => doc.pages[hit.page - 1]?.layer) && (
            <p className="hint">Текст распознан со скана. Сверьте числа с оригиналом.</p>
          )}
          {sources.map(({ doc, hit }, i) => (
            <button key={i} className="quote" onClick={() => open({ doc, hit })}>
              <span className="row">
                <FileText />
                <strong>{doc.file.name}</strong>
                <span>стр. {hit.page}</span>
                <ArrowUpRight />
              </span>
              <span className="quoteText">{hit.quote}</span>
            </button>
          ))}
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
      )}
    </div>
  );
}

export function Documents({
  files,
  upload,
  open,
  remove,
  example,
}: {
  files: DocumentItem[];
  upload: () => void;
  open: (s: Source) => void;
  remove: (doc: DocumentItem) => void;
  example: () => void;
}) {
  const [filter, search] = useState("");
  const rows = files.filter((d) => d.file.name.toLowerCase().includes(filter.toLowerCase().trim()));
  return (
    <div className="inner">
      <div className="row">
        <h2>Мои документы</h2>
        <Button className="primary" onClick={upload}>
          <Plus />
          Добавить PDF
        </Button>
      </div>
      <p>Хранятся только в этом браузере</p>
      <div className="search">
        <Search />
        <input
          aria-label="Поиск документов"
          placeholder="Найти по названию"
          value={filter}
          onChange={(e) => search(e.target.value)}
        />
      </div>
      {rows.map((d) => (
        <div className="row item" key={d.id}>
          <button className="file" onClick={() => open({ doc: d })}>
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
      {!rows.length && <p>Документов не найдено</p>}
      {!files.some((d) => d.prompt) && (
        <button onClick={example}>
          Открыть пример
          <ArrowUpRight />
        </button>
      )}
    </div>
  );
}

import { ready } from "./use-offline";
export { ready };
export function Availability({ status }: { status: string }) {
  const done = status === ready;
  return (
    <div className="safe" role="status">
      {done ? <ShieldCheck /> : <LoaderCircle />}
      <div>
        {status}
        <small>
          {done
            ? "Просмотр PDF и распознавание на русском и английском языках доступны офлайн."
            : "Для загрузки ресурсов требуется подключение к сети."}
        </small>
      </div>
    </div>
  );
}
export function Archive({
  status,
  missing,
  version,
  update,
  retry,
  bytes,
  clear,
  children,
  temporary,
}: {
  status: string;
  missing: string[];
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
  const [storedSize, set] = useState(0);
  useEffect(() => {
    if (status === ready)
      void fetch("./resources.json")
        .then((r) => r.json())
        .then((data) => set(data.bytes))
        .catch(() => {});
  }, [status]);
  const resources = status === ready ? storedSize : 0;
  const size = (n: number) =>
    new Intl.NumberFormat("ru", { maximumFractionDigits: 1 }).format(n / 1e6) + " МБ";
  return (
    <div className="inner archive">
      <h2>На этом устройстве</h2>
      <p>
        {temporary ? "Данные доступны только до закрытия вкладки." : "Данные доступны в текущем браузере."}
      </p>
      <Availability status={status} />
      <div className="offline-tools">
        <div>
          <strong>Распознавание · русский и английский</strong>
          <small>
            {status === ready
              ? "Оба языка и движок проверены"
              : languages.length
                ? "Восстановите языки · " + languages.join(", ")
                : "Языки загружаются вместе с приложением"}
            {version && " · " + version.slice(0, 8)}
          </small>
        </div>
        {retry && (
          <Button onClick={retry}>{status === ready ? "Проверить ресурсы" : "Повторить загрузку"}</Button>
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
      <h3>{["Откройте PDF", "Задайте вопрос", "Сверьте с оригиналом"][step - 1]}</h3>
      <p>
        {
          [
            "Можно начать со своего файла или примера. Документы остаются на устройстве.",
            "Введите слова из документа. Поиск найдёт подходящую строку.",
            "Нажмите на номер цитаты. Откроется страница с выделенным ответом.",
          ][step - 1]
        }
      </p>
      <div className="row">
        <button onClick={close}>Пропустить</button>
        <Button className="primary" onClick={next}>
          {step === 3 ? "К примеру" : "Далее"}
          <ArrowRight />
        </Button>
      </div>
    </Modal>
  );
}
