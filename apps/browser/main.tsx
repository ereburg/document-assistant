import { DataTools } from "./data-tools";
import { createRoot } from "react-dom/client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  Sun,
  Moon,
  PanelLeft,
  Plus,
  Files,
  HardDrive,
  ArrowUp,
  X,
  MessageSquare,
  Menu,
  FolderOpen,
  HelpCircle,
  LoaderCircle,
  type LucideIcon,
} from "lucide-react";
import {
  empty,
  examples,
  questionFor,
  withoutDocument,
  type Library,
  type DocumentItem,
  type Chat,
} from "./model";
import {
  readLibrary,
  saveLibrary,
  savePreferences,
  StorageIssue,
  message,
  type Preferences,
} from "./storage";
import { useOffline } from "./use-offline";
import { PdfIssue } from "./processing";
import { ingest } from "./pdf";
import { Reader, type Source } from "./reader";
import { Start, Message, Archive, Documents, Modal, Coach, ready } from "./controls";
import "./style.css";

const mobile = matchMedia("(max-width:900px)");
function watch(fn: () => void) {
  mobile.addEventListener("change", fn);
  return () => mobile.removeEventListener("change", fn);
}
function icon(I: LucideIcon, fn: () => void, label: string, cls = "") {
  return (
    <button type="button" className={"icon " + cls} title={label} aria-label={label} onClick={fn}>
      <I />
    </button>
  );
}
type Screen = "start" | "chat" | "docs" | "settings";
function App() {
  const { status, missing, version, update: offlineUpdate, retry: repair } = useOffline();
  const small = useSyncExternalStore(watch, () => mobile.matches);
  const [screen, set] = useState<Screen>("start");
  const [dark, theme] = useState(() => {
    try {
      return (
        (localStorage.getItem("context-theme") ??
          (matchMedia("(prefers-color-scheme:dark)").matches ? "dark" : "light")) === "dark"
      );
    } catch {
      return false;
    }
  });
  const [mode, setMode] = useState<"opening" | "local" | "session">("opening");
  const [data, update] = useState(empty);
  const [active, select] = useState("");
  const [source, read] = useState<Source>();
  const [wide, expand] = useState(false);
  const [drawer, menu] = useState(false);
  const [collapsed, toggle] = useState(false);
  const [step, tour] = useState(0);
  const [busy, load] = useState("Открываем хранилище…");
  const [job, setJob] = useState<AbortController>();
  const [retry, setRetry] = useState<File>();
  const [error, warn] = useState("");
  const [confirmation, confirm] = useState<DocumentItem | "all">();
  const [question, edit] = useState("");
  const [scope, limit] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const origin = useRef<HTMLElement | null>(null);
  const thread = useRef<HTMLDivElement>(null);
  const chat = data.chats.find((c) => c.id === active);
  const files = data.documents;
  const current = files.find((d) => d.id === scope);
  const start = screen === "start";
  const rail = !!source || collapsed;
  const modalReader = source && (small || wide);
  useEffect(() => {
    void readLibrary()
      .then(({ data: value, preferences }) => {
        update(value);
        if (preferences) {
          theme(preferences.dark);
          toggle(preferences.collapsed);
        }
        if (value.documents.length) {
          const selected = value.chats.find((c) => c.id === preferences?.active) ?? value.chats[0];
          set("chat");
          select(selected?.id ?? "");
          limit(selected?.scope ?? "");
        }
        setMode("local");
      })
      .catch((e) => {
        setMode("session");
        warn(
          e instanceof StorageIssue
            ? e.message
            : "Не удалось открыть хранилище. Скачайте копию перед закрытием вкладки.",
        );
      })
      .finally(() => load(""));
  }, []);
  useEffect(() => {
    if (mode !== "local" || busy) return;
    void savePreferences({ dark, collapsed, active: active || data.chats[0]?.id || "" }, data.revision)
      .then(() => {
        try {
          localStorage.removeItem("context-theme");
        } catch {
          /* legacy setting */
        }
      })
      .catch((e) => warn(message(e)));
  }, [mode, dark, collapsed, active, data.revision, data.chats, busy]);
  useEffect(() => {
    if (thread.current && screen === "chat") thread.current.scrollTop = thread.current.scrollHeight;
  }, [chat, screen]);
  function close() {
    read(undefined);
    expand(false);
    requestAnimationFrame(() => {
      const target = origin.current;
      if (target?.isConnected) target.focus({ preventScroll: true });
      else input.current?.focus({ preventScroll: true });
    });
  }
  useEffect(() => {
    if (!source) return;
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape" && !document.querySelector("dialog[open]")) close();
    }
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [source]);
  function open(s: Source) {
    origin.current = document.activeElement as HTMLElement;
    read(s);
    expand(false);
  }
  function go(s: Screen, id = "") {
    set(s);
    if (s === "chat" || s === "start") select(id);
    read(undefined);
    expand(false);
    menu(false);
    tour(0);
    edit("");
    limit(data.chats.find((c) => c.id === id)?.scope ?? "");
    setRetry(undefined);
    warn("");
  }
  async function run(task: () => Promise<void>) {
    if (busy) return;
    load("Обработка…");
    setRetry(undefined);
    warn("");
    try {
      await task();
    } catch (e) {
      warn(
        e instanceof StorageIssue ||
          e instanceof PdfIssue ||
          (e instanceof Error && /^(Данные изменились|Пример недоступен)/.test(e.message))
          ? e.message
          : "Не удалось обработать или сохранить PDF. Проверьте файл и свободное место.",
      );
    } finally {
      load("");
    }
  }
  async function save(next: Library, preferences?: Preferences) {
    if (mode === "session") {
      update({ ...next, revision: data.revision + 1 });
      return;
    }
    try {
      update(
        await saveLibrary(data, next, preferences ?? { dark, collapsed, active: next.chats[0]?.id ?? "" }),
      );
    } catch (e) {
      throw new StorageIssue(message(e));
    }
  }
  async function restore({ data: copy, preferences }: { data: Library; preferences: Preferences }) {
    await save({ ...copy, revision: data.revision }, preferences);
    theme(preferences.dark);
    toggle(preferences.collapsed);
    const selected = copy.chats.find((c) => c.id === preferences.active) ?? copy.chats[0];
    go(selected ? "chat" : copy.documents.length ? "docs" : "start", selected?.id);
    limit(selected?.scope ?? "");
  }
  function upload() {
    file.current?.click();
  }
  function add(pdf: File) {
    void run(async () => {
      const controller = new AbortController();
      setJob(controller);
      let doc: DocumentItem;
      try {
        doc = { ...(await ingest(pdf, load, controller.signal)), id: crypto.randomUUID() };
        controller.signal.throwIfAborted();
      } catch (error) {
        setRetry(pdf);
        if (controller.signal.aborted) throw new PdfIssue("Обработка отменена. Файл не сохранён.");
        throw error;
      } finally {
        setJob(undefined);
      }
      load("Сохраняем документ…");
      await save({ ...data, documents: [doc, ...files] });
      go("chat");
      limit(doc.id);
      requestAnimationFrame(() => input.current?.focus());
    });
  }
  function demo(guide = false) {
    void run(async () => {
      const samples = await examples();
      const doc = samples[0];
      const documents = [...files.filter((d) => !d.prompt), ...samples];
      const chat: Chat = {
        id: crypto.randomUUID(),
        updated: Date.now(),
        turns: [questionFor([doc], doc.prompt!)],
      };
      await save({
        ...data,
        documents,
        chats: [
          chat,
          ...data.chats.filter(
            (c) =>
              c.turns.length !== 1 || c.turns[0].source?.id !== "scan" || c.turns[0].question !== doc.prompt,
          ),
        ],
      });
      go("chat", chat.id);
      if (guide) tour(2);
      else open({ doc, hit: chat.turns[0].source?.hit });
    });
  }
  function ask(prompt = question) {
    const text = prompt.trim();
    if (!text) return;
    void run(async () => {
      const turn = questionFor(
        files,
        text,
        scope || undefined,
        chat?.scope === (scope || undefined) ? chat?.turns.at(-1) : undefined,
      );
      const next = {
        id: chat?.id ?? crypto.randomUUID(),
        scope: scope || undefined,
        turns: [...(chat?.turns ?? []), turn],
        updated: Date.now(),
      };
      await save({ ...data, chats: [next, ...data.chats.filter((c) => c.id !== next.id)] });
      read(undefined);
      select(next.id);
      edit("");
      requestAnimationFrame(() => input.current?.focus());
    });
  }
  function remove() {
    if (!confirmation) return;
    const next =
      confirmation === "all" ? { ...empty, revision: data.revision } : withoutDocument(data, confirmation.id);
    confirm(undefined);
    void run(async () => {
      const reset = confirmation === "all";
      await save(next, reset ? { active: "", dark: false, collapsed: false } : undefined);
      if (reset) {
        theme(false);
        toggle(false);
      }
      select(next.chats[0]?.id ?? "");
      go(next.documents.length ? "docs" : "start");
    });
  }
  const light = icon(dark ? Sun : Moon, () => theme(!dark), "Сменить тему");
  const logo = <span aria-hidden="true" className="logo" />;
  const side = (
    <aside>
      <div className="row brand">
        {logo}Контекст{icon(drawer ? X : PanelLeft, () => (drawer ? menu(false) : toggle(true)), "Свернуть")}
      </div>
      <button className={start ? "new" : "plain"} onClick={() => go(files.length ? "chat" : "start")}>
        <Plus />
        Новый диалог
      </button>
      <button className={screen === "docs" ? "selected" : ""} onClick={() => go("docs")}>
        <Files />
        Документы<small>{files.length}</small>
      </button>
      <button onClick={() => go(files.length ? "chat" : "start", data.chats[0]?.id)}>
        <MessageSquare />
        Диалоги
      </button>
      <div className="history">
        {data.chats.length > 0 && <div className="caption">Недавние</div>}
        {data.chats.map((c) => (
          <button
            key={c.id}
            title={c.turns[0].question}
            onClick={() => go("chat", c.id)}
            className={"recent " + (active === c.id ? "selected" : "")}
          >
            {c.turns[0].question}
          </button>
        ))}
      </div>
      <div className="bottom">
        <button className={screen === "settings" ? "selected" : ""} onClick={() => go("settings")}>
          <HardDrive />
          Хранилище
        </button>
        <button
          onClick={() => {
            go("start");
            tour(1);
          }}
        >
          <HelpCircle />
          Как это работает
        </button>
      </div>
    </aside>
  );
  const bytes =
    screen === "settings"
      ? files.reduce((sum, d) => sum + d.file.size + new Blob([JSON.stringify(d.pages)]).size, 0) +
        (data.chats.length ? new Blob([JSON.stringify(data.chats)]).size : 0)
      : 0;
  return (
    <div
      className={
        "web frame " +
        (dark ? "dark " : "") +
        (source ? "source " : "") +
        (wide ? "wide " : "") +
        (step ? "guide g" + step : "")
      }
    >
      <input
        hidden
        aria-label="PDF · до 10 страниц и 15 МБ"
        ref={file}
        type="file"
        accept=".pdf,application/pdf"
        disabled={!!busy}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) add(f);
        }}
      />
      {drawer && (
        <Modal name="История" close={() => menu(false)} kind="drawer">
          {side}
        </Modal>
      )}
      {!small &&
        !wide &&
        (rail ? (
          <nav>
            {logo}
            {icon(PanelLeft, () => (source ? menu(true) : toggle(false)), "Диалоги")}
            {icon(Plus, () => go(files.length ? "chat" : "start"), "Новый диалог", "selected")}
            {icon(Files, () => go("docs"), "Документы")}
            <div className="bottom">
              {icon(HardDrive, () => go("settings"), "Хранилище")}
              {light}
            </div>
          </nav>
        ) : (
          side
        ))}
      <main hidden={!!modalReader} inert={!!busy}>
        <header>
          {small && icon(Menu, () => menu(true), "История")}
          <b>{{ start: "Новый диалог", docs: "Документы", settings: "Хранилище", chat: "Диалог" }[screen]}</b>
          <button className="status" title={status} aria-label={status} onClick={() => go("settings")}>
            <i />
            {status === ready ? "Без сети" : status.startsWith("Загрузка") ? "Загрузка…" : "Нет кеша"}
          </button>
          {(!rail || small) && light}
        </header>
        {mode === "session" && (
          <div className="temporary" role="status">
            Временный режим. Данные исчезнут при закрытии вкладки.
          </div>
        )}
        <section key={screen} ref={thread}>
          {start ? (
            <Start upload={upload} example={() => demo()} tour={() => tour(1)} />
          ) : screen === "docs" ? (
            <Documents files={files} upload={upload} open={open} remove={confirm} example={() => demo()} />
          ) : screen === "settings" ? (
            <Archive
              status={status}
              missing={missing}
              version={version}
              update={offlineUpdate}
              retry={repair}
              bytes={bytes}
              clear={() => confirm("all")}
              temporary={mode === "session"}
            >
              <DataTools
                temporary={mode === "session"}
                data={data}
                preferences={{ dark, collapsed, active: active || data.chats[0]?.id || "" }}
                run={run}
                restore={restore}
              />
            </Archive>
          ) : (
            <div className="thread" aria-live="polite">
              {!chat && (
                <div className="empty">
                  <h2>Задайте вопрос</h2>
                  <p>Используйте слова из документа. Нажмите на цитату, чтобы сверить ответ с оригиналом.</p>
                  {current && (
                    <button className="outline" onClick={() => open({ doc: current })}>
                      <Files />
                      {current.file.name}
                    </button>
                  )}
                  {files
                    .filter((d) => d.prompt && (!current || current === d))
                    .map((d) => (
                      <button key={d.id} onClick={() => ask(d.prompt)}>
                        <MessageSquare />
                        {d.prompt}
                      </button>
                    ))}
                  <button className="hint" onClick={() => demo()}>
                    Открыть пример
                  </button>
                </div>
              )}
              {chat?.turns.map((turn, j) => (
                <Message key={chat.id + "-" + j} turn={turn} documents={files} open={open} />
              ))}
            </div>
          )}
        </section>
        {screen === "chat" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              ask();
            }}
          >
            <input
              ref={input}
              aria-label="Вопрос по PDF"
              placeholder="Задайте вопрос по документам"
              value={question}
              onChange={(e) => edit(e.target.value)}
            />
            <div className="row">
              {
                <button type="button" className="icon" aria-label="Добавить PDF" onClick={upload}>
                  <Plus />
                </button>
              }
              <FolderOpen />
              <select aria-label="Область поиска" value={scope} onChange={(e) => limit(e.target.value)}>
                <option value="">Все документы</option>
                {files.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.file.name}
                  </option>
                ))}
              </select>
              <button aria-label="Найти ответ" disabled={!question.trim() || !!busy} className="send">
                <ArrowUp />
              </button>
            </div>
          </form>
        )}
      </main>
      {source && (
        <Reader
          key={source.doc.id + "-" + source.hit?.page + "-" + source.hit?.quote}
          {...source}
          wide={wide}
          expand={() => expand(!wide)}
          close={close}
        />
      )}
      {busy && (
        <div className="toast" role="status">
          <LoaderCircle />
          <span>{busy}</span>
          {job && (
            <button className="job-action" onClick={() => job.abort()}>
              Отменить
            </button>
          )}
        </div>
      )}
      {error && (
        <div className="toast" role="alert">
          <span>{error}</span>
          {retry && (
            <button className="job-action" onClick={() => add(retry)}>
              Повторить
            </button>
          )}
          {icon(
            X,
            () => {
              setRetry(undefined);
              warn("");
            },
            "Скрыть ошибку",
          )}
        </div>
      )}
      {confirmation && (
        <Modal name="Удаление" close={() => confirm(undefined)}>
          <h3>
            {confirmation === "all"
              ? "Удалить документы и диалоги?"
              : "Удалить " + confirmation.file.name + "?"}
          </h3>
          <p>
            {confirmation === "all"
              ? "Документы, диалоги и настройки будут удалены. Ресурсы для работы без сети останутся."
              : "Файл и связанные ответы будут удалены."}{" "}
            Отменить удаление нельзя.
          </p>
          <div className="row">
            <button onClick={() => confirm(undefined)}>Отмена</button>
            <button className="danger" onClick={remove}>
              Удалить
            </button>
          </div>
        </Modal>
      )}
      {step > 0 && !busy && (
        <Coach
          step={step}
          close={() => tour(0)}
          next={() => {
            if (step === 1) {
              tour(0);
              demo(true);
            } else if (step === 2) tour(3);
            else {
              tour(0);
              const hit = chat?.turns[0].source?.hit;
              const doc = files.find((d) => d.id === "scan");
              if (doc) open({ doc, hit });
            }
          }}
        />
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
