import { StepCount } from "@context/ui/workspace";
import { FileCard, FileList } from "@context/ui/files";
import { Avatar, Badge, EmptyState, Tabs, tabPanel } from "@context/ui/states";
import { Alert, AlertTitle, AlertDescription, DropdownMenu, Popover } from "@context/ui/feedback";
import { Input } from "@context/ui/fields";
import { DialogSurface } from "@context/ui/dialog";
import { Action, Button, IconAction } from "@context/ui/button";
import { AddIcon, CopyIcon, DeleteIcon, DownloadIcon, SearchIcon } from "@context/ui/icons";
import type { Space } from "./spaces";
import { Folder, BookOpen, RotateCcw, Files, FolderOpen } from "lucide-react";
import { Choices, Sources, type SourceOptions } from "./sources";
import { useId, useLayoutEffect, useState, type ReactNode, useEffect, useRef } from "react";
import {
  ArrowRight,
  Pencil,
  ListFilter,
  ArrowUpRight,
  FileText,
  ShieldCheck,
  CheckCheck,
  Ellipsis,
  MessageSquare,
  Info,
  X,
} from "lucide-react";

import type { Citation, DocumentItem, Turn } from "./model";
import type { Source } from "./reader";

export function MessageHeading({ question }: { question: string }) {
  return (
    <>
      <div className="bubble">{question}</div>
      <div className="author">
        <Avatar name="Контекст" decorative>
          <span className="logo" />
        </Avatar>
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
            <Action className="choice-action" onClick={() => select()}>
              <ListFilter />
              Все варианты · {turn.choices.length}
            </Action>
          )}
          <Action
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
            {copied ? <CheckCheck /> : <CopyIcon />}
            {copied || "Копировать"}
          </Action>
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
            <Action className="choice-action" onClick={revise}>
              <Pencil />
              Изменить вопрос
            </Action>
          )}
        </div>
      )}
    </div>
  );
}

export function ExampleActions({
  more,
  personal,
  trigger,
}: {
  more: () => void;
  personal: () => void;
  trigger?: React.Ref<HTMLButtonElement>;
}) {
  return (
    <div className="example-actions">
      <Action className="more-examples" ref={trigger} onClick={more}>
        <Files /> Другие примеры
      </Action>
      <Action className="more-examples" onClick={personal}>
        <FolderOpen /> К своим PDF
      </Action>
    </div>
  );
}

export function SpaceSwitch({
  space,
  change,
  panelId,
}: {
  space: Space;
  change: (value: Space) => void;
  panelId?: string;
}) {
  return (
    <Tabs<Space>
      panelId={panelId}
      label="Раздел библиотеки"
      className="spaces"
      value={space}
      onChange={change}
      items={[
        {
          value: "personal",
          label: (
            <>
              <Folder />
              Свои PDF
            </>
          ),
        },
        {
          value: "examples",
          label: (
            <>
              <BookOpen />
              Примеры
            </>
          ),
        },
      ]}
    />
  );
}

export function LocalFileCard({
  doc: d,
  open,
  ask,
  remove,
}: Pick<LibraryProps, "open" | "ask" | "remove"> & { doc: DocumentItem }) {
  return (
    <FileCard
      format={d.file.type === "text/markdown" ? "MD" : "PDF"}
      opener={
        <button
          type="button"
          className="file"
          title={d.file.name}
          onClick={(event) => open({ doc: d }, event.currentTarget)}
        >
          {d.file.name}
        </button>
      }
      meta={
        <>
          <Badge tone={d.prompt ? "neutral" : "success"}>{d.prompt ? "Пример" : "На устройстве"}</Badge>
          <span>
            {d.pages.some((p) => p.layer) && "Скан · "}
            {d.pages.length} стр.
          </span>
        </>
      }
      actions={!d.prompt && <FileMenu doc={d} open={open} ask={ask} remove={remove} />}
    />
  );
}
function FileMenu({
  doc,
  open,
  remove,
  ask,
}: Pick<React.ComponentProps<typeof Documents>, "open" | "remove" | "ask"> & { doc: DocumentItem }) {
  const ref = useRef<HTMLButtonElement>(null);
  const label = "Действия с файлом «" + doc.file.name + "»";
  return (
    <DropdownMenu
      label={label}
      trigger={
        <IconAction ref={ref} className="icon" label={label}>
          <Ellipsis />
        </IconAction>
      }
    >
      <button
        type="button"
        role="menuitem"
        tabIndex={-1}
        onClick={() => open({ doc }, ref.current ?? undefined)}
      >
        <FileText />
        Открыть документ
      </button>
      <button type="button" role="menuitem" tabIndex={-1} onClick={() => ask(doc)}>
        <MessageSquare />
        Спросить по файлу
      </button>
      <hr />
      <button type="button" role="menuitem" tabIndex={-1} data-danger="" onClick={() => remove(doc)}>
        <DeleteIcon />
        Удалить
      </button>
    </DropdownMenu>
  );
}

type LibraryProps = {
  space: Space;
  change?: (space: Space) => void;
  reset: () => void;
  files: DocumentItem[];
  upload: () => void;
  open: (s: Source, trigger?: HTMLElement) => void;
  remove: (doc: DocumentItem) => void;
  ask: (doc: DocumentItem) => void;
  example: () => void;
};
export function Documents(props: LibraryProps) {
  const panelId = useId();
  const { change, space } = props;
  return (
    <div className="inner">
      {change && <SpaceSwitch space={space} panelId={panelId} change={change} />}
      <div {...(change ? tabPanel(panelId, space) : {})} className="library-content">
        <DocumentList key={space} {...props} />
      </div>
    </div>
  );
}
function DocumentList({ space, reset, files, upload, open, remove, ask, example }: LibraryProps) {
  const input = useRef<HTMLInputElement>(null);
  const [filter, search] = useState("");
  const samples = space === "examples";
  const rows = files.filter((d) => d.file.name.toLowerCase().includes(filter.toLowerCase().trim()));
  return (
    <>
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
              <AddIcon />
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
        <div className="search kui-group">
          <SearchIcon />
          <Input
            embedded
            aria-label="Поиск документов"
            ref={input}
            placeholder="Найти по названию"
            value={filter}
            onChange={(e) => search(e.target.value)}
          />
        </div>
      )}
      {rows.length > 0 && (
        <FileList label={samples ? "Примеры документов" : "Мои документы"}>
          {rows.map((d) => (
            <LocalFileCard key={d.id} doc={d} open={open} ask={ask} remove={remove} />
          ))}
        </FileList>
      )}
      {!rows.length && (
        <EmptyState
          className="library-empty"
          icon={files.length ? <SearchIcon /> : samples ? <BookOpen /> : <Folder />}
          heading={
            <span role="status">
              {files.length
                ? "Документов не найдено"
                : samples
                  ? "Здесь будут примеры"
                  : "Здесь будут ваши PDF"}
            </span>
          }
          description={
            files.length
              ? "Проверьте название или попробуйте другое слово."
              : samples
                ? "Выберите вопрос, чтобы открыть первый пример."
                : "Добавьте PDF, чтобы задать первый вопрос."
          }
        >
          {files.length > 0 && (
            <Button
              variant="outline"
              onClick={() => {
                search("");
                input.current?.focus();
              }}
            >
              Очистить поиск
            </Button>
          )}
        </EmptyState>
      )}
      {samples && files.length > 0 && (
        <Action className="reset-examples" data-danger="" onClick={reset}>
          <RotateCcw />
          Сбросить примеры
        </Action>
      )}
      {!samples && !filter.trim() && (
        <Action onClick={example}>
          Открыть пример
          <ArrowUpRight />
        </Action>
      )}
    </>
  );
}

import { idle, ready, noSpace, loading, unavailable, type Transfer } from "./use-offline";
import { Preparation } from "./welcome";
export { ready };
export function Availability({ status }: { status: string }) {
  const tone =
    status === ready ? "success" : status === loading ? "loading" : status === idle ? "info" : "error";
  return (
    <Alert
      className="offline-notice"
      tone={tone}
      icon={status === ready ? <ShieldCheck /> : status === idle ? <DownloadIcon /> : undefined}
    >
      <AlertTitle>{status}</AlertTitle>
      <AlertDescription>
        {status === ready
          ? "Просмотр PDF и распознавание на русском и английском языках доступны офлайн."
          : status === noSpace
            ? "Освободите место на устройстве и повторите загрузку."
            : status === unavailable
              ? "Для работы без сети нужен браузер с поддержкой офлайн-хранилища."
              : tone === "error"
                ? "Проверьте подключение и свободное место, затем повторите загрузку."
                : "Для загрузки ресурсов требуется подключение к сети."}
      </AlertDescription>
    </Alert>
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
      <div className="storage-heading">
        <h3>Примерно {size(bytes + resources)}</h3>
        <Popover
          label="Что занимает место"
          placement="bottom-start"
          trigger={
            <IconAction className="icon" label="Что занимает место">
              <Info />
            </IconAction>
          }
        >
          <div className="storage-title">
            <strong>Что занимает место</strong>
            <IconAction className="icon" label="Закрыть" data-kui-dismiss="">
              <X />
            </IconAction>
          </div>
          <p>
            В размер входят документы, их текст, диалоги и загруженные ресурсы. При удалении документов и
            диалогов офлайн-пакет останется в браузере.
          </p>
        </Popover>
      </div>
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
      <Action data-danger="" disabled={!bytes} onClick={clear}>
        <DeleteIcon />
        Удалить документы и диалоги
      </Action>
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
  const custom = kind === "drawer" || kind.startsWith("coach");
  return (
    <DialogSurface
      open
      placement={custom ? "custom" : "adaptive"}
      className={kind}
      aria-label={name}
      onRequestClose={close}
    >
      <div className={custom ? undefined : "kui-dialog-content"}>{children}</div>
    </DialogSurface>
  );
}

export function Coach({ step, next, close }: { step: number; next: () => void; close: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    const dialog = heading.current?.closest("dialog");
    const target = dialog?.closest(".web")?.querySelector([".actions", "form", ".quote"][step - 1]);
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
    position();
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
      <StepCount index={step - 1} total={3} />
      <h3 ref={heading} aria-live="polite">
        {["Откройте пример", "Задайте вопрос", "Сверьте с оригиналом"][step - 1]}
      </h3>
      <p>
        {
          [
            "Покажем поиск на примере памятки. Свой PDF можно добавить позже.",
            "Здесь можно спросить, например, где получить результаты анализов.",
            "Откройте цитату, чтобы увидеть ответ на странице документа.",
          ][step - 1]
        }
      </p>
      <div className="row">
        <Action onClick={close}>Пропустить</Action>
        <Button className="primary" onClick={next}>
          {step === 3 ? "Открыть цитату" : "Далее"}
          <ArrowRight />
        </Button>
      </div>
    </Modal>
  );
}
