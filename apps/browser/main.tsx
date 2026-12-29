import {
  belongsTo,
  chatSpace,
  references,
  initialSelection,
  resetExamples,
  scopeFor,
  type Space,
} from "./spaces";
import { AnswerPlayback, PreferencesDialog, useDemoMode } from "./playback";
import { demonstration } from "./demo";
import { scenarios, type Scenario } from "./scenarios";
import { ScenarioPicker } from "./scenario-picker";
import { DataTools } from "./data-tools";
import { createRoot } from "react-dom/client";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  Sun,
  Moon,
  PanelLeft,
  Plus,
  Files,
  HardDrive,
  Settings,
  Play,
  ArrowUp,
  X,
  MessageSquare,
  Menu,
  FolderOpen,
  Download,
  HelpCircle,
  LoaderCircle,
  type LucideIcon,
} from "lucide-react";
import {
  empty,
  questionFor,
  selectChoice,
  type Citation,
  withoutDocument,
  type Library,
  type DocumentItem,
} from "./model";
import {
  readLibrary,
  saveLibrary,
  savePreferences,
  StorageIssue,
  message,
  type Preferences,
} from "./storage";
import { idle, loading, useOffline } from "./use-offline";
import { PdfIssue } from "./processing";
import { ingest, thumbnail, localThumbnail } from "./pdf";
import { Reader, type Source } from "./reader";
import { Start, Processing, Preparation, percentOf, type Job } from "./welcome";
import { Message, Archive, Documents, SpaceSwitch, Modal, Coach, ready } from "./controls";
import "./style.css";

const mobile = matchMedia("(max-width:900px)");
function touchScreen() {
  return mobile.matches || matchMedia("(pointer: coarse)").matches;
}
function watch(fn: () => void) {
  mobile.addEventListener("change", fn);
  return () => mobile.removeEventListener("change", fn);
}
function icon(I: LucideIcon, fn: () => void, label: string, cls = "", disabled = false) {
  return (
    <button
      type="button"
      className={"icon " + cls}
      disabled={disabled}
      title={label}
      aria-label={label}
      onClick={fn}
    >
      <I />
    </button>
  );
}
type Screen = "start" | "chat" | "docs" | "settings";
type Reply = { next: Library; example: boolean };
function App() {
  const demoMode = useDemoMode();
  const [preferencesOpen, settings] = useState(false);
  const [reply, play] = useState<Reply>();
  const [notice, showNotice] = useState(false);
  const [pendingPdf, queuePdf] = useState<File>();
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
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#151716" : "#ffffff");
  }, [dark]);
  const [mode, setMode] = useState<"opening" | "local" | "session">("opening");
  const [data, update] = useState(empty);
  const [space, switchSpace] = useState<Space>("personal");
  const recent = useRef<Partial<Record<Space, string>>>({});
  const [active, select] = useState("");
  const [source, read] = useState<Source>();
  const [wide, expand] = useState(false);
  const [drawer, menu] = useState(false);
  const [collapsed, toggle] = useState(false);
  const [picking, pick] = useState(false);
  const [step, tour] = useState(0);
  const [busy, load] = useState("Открываем хранилище…");
  const [job, setJob] = useState<Job & { controller: AbortController }>();
  const badge = useRef<HTMLButtonElement>(null);
  const [retry, setRetry] = useState<File>();
  const [error, warn] = useState("");
  const [confirmation, confirm] = useState<DocumentItem | "all" | "examples">();
  const [question, edit] = useState("");
  const [scope, limit] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const examplesButton = useRef<HTMLButtonElement>(null);
  const origin = useRef<HTMLElement | null>(null);
  const thread = useRef<HTMLDivElement>(null);
  const view = reply ? "chat" : screen;
  const files = useMemo(
    () => data.documents.filter((d) => belongsTo(d.id) === space),
    [data.documents, space],
  );
  const history = useMemo(() => data.chats.filter((c) => chatSpace(c) === space), [data.chats, space]);
  const chat = reply?.example ? undefined : history.find((c) => c.id === active);
  const mixed = !!chat && !chat.space && references(chat).size > 1;
  const samples = space === "examples";
  const preferences = { dark, collapsed, active, space };
  const current = files.find((d) => d.id === scope);
  const start = view === "start";
  function dismissDownload() {
    showNotice(false);
    queuePdf(undefined);
    badge.current?.focus({ preventScroll: true });
  }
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
        if (value.documents.length || value.chats.length) {
          const { chat: selected, space: group } = initialSelection(value, preferences);
          switchSpace(group);
          set(selected || value.documents.some((d) => belongsTo(d.id) === group) ? "chat" : "docs");
          select(selected?.id ?? "");
          limit(scopeFor(selected));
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
    void savePreferences({ dark, collapsed, active, space }, data.revision)
      .then(() => {
        try {
          localStorage.removeItem("context-theme");
        } catch {
          /* legacy setting */
        }
      })
      .catch((e) => warn(message(e)));
  }, [mode, dark, collapsed, active, space, data.revision, busy]);
  useLayoutEffect(() => {
    if (thread.current && view === "chat") {
      const overview = !reply && chat?.turns.length === 1 && chat.turns[0].additionalSources?.length;
      const panel = thread.current;
      if ((demoMode.enabled || chat?.turns.at(-1)?.choices) && !step) {
        const last = panel.querySelector<HTMLElement>(".message:last-of-type");
        if (last) {
          const top = last.getBoundingClientRect().top - panel.getBoundingClientRect().top;
          panel.scrollTop += top - 24;
          return;
        }
      }
      panel.scrollTop = overview ? 0 : panel.scrollHeight;
    }
  }, [chat, view, reply, demoMode.enabled, step]);
  function close() {
    read(undefined);
    expand(false);
    requestAnimationFrame(() => {
      const target = origin.current;
      if (target?.isConnected) target.focus({ preventScroll: true });
      else if (!touchScreen()) input.current?.focus({ preventScroll: true });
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
  function open(s: Source, trigger?: HTMLElement) {
    play(undefined);
    // WebKit may leave the previous input active when a button is tapped.
    origin.current = trigger ?? (document.activeElement as HTMLElement);
    read(s);
    expand(false);
  }
  function go(s: Screen, id = "") {
    play(undefined);
    set(s);
    showNotice(false);
    if (s === "chat" || s === "start") select(id);
    read(undefined);
    expand(false);
    menu(false);
    tour(0);
    edit("");
    limit(scopeFor(data.chats.find((c) => c.id === id)));
    setRetry(undefined);
    warn("");
  }
  function changeSpace(group: Space) {
    if (group === space) return;
    if (active) recent.current[space] = active;
    const chats = data.chats.filter((c) => chatSpace(c) === group);
    const previous = chats.find((c) => c.id === recent.current[group]) ?? chats[0];
    switchSpace(group);
    go(
      screen === "docs" || (!previous && !data.documents.some((doc) => belongsTo(doc.id) === group))
        ? "docs"
        : "chat",
      previous?.id,
    );
    select(previous?.id ?? "");
  }
  function newChat() {
    if (!files.length && samples) {
      menu(false);
      pick(true);
      return;
    }
    go(files.length ? "chat" : "start");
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
        await saveLibrary(
          data,
          next,
          preferences ?? {
            dark,
            collapsed,
            active: next.chats[0]?.id ?? "",
            space: next.chats.length ? chatSpace(next.chats[0]) : space,
          },
        ),
      );
    } catch (e) {
      throw new StorageIssue(message(e));
    }
  }
  async function restore({ data: copy, preferences }: { data: Library; preferences: Preferences }) {
    await save({ ...copy, revision: data.revision }, preferences);
    theme(preferences.dark);
    toggle(preferences.collapsed);
    recent.current = {};
    const { chat: selected, space: group } = initialSelection(copy, preferences);
    switchSpace(group);
    select(selected?.id ?? "");
    go(selected ? "chat" : copy.documents.length ? "docs" : "start", selected?.id);
    limit(scopeFor(selected));
  }
  function upload() {
    file.current?.click();
  }
  function add(pdf: File) {
    void run(async () => {
      const controller = new AbortController();
      setJob({ controller, name: pdf.name, started: Date.now() });
      let doc: DocumentItem;
      try {
        const result = await ingest(
          pdf,
          (page) => {
            setJob((current) => current && { ...current, page });
          },
          controller.signal,
        );
        doc = { ...result, id: crypto.randomUUID() };
        controller.signal.throwIfAborted();
      } catch (error) {
        setRetry(pdf);
        if (controller.signal.aborted) throw new PdfIssue("Обработка отменена. Файл не сохранён.");
        throw error;
      } finally {
        setJob(undefined);
      }
      load("Сохраняем документ…");
      await save(
        { ...data, documents: [doc, ...data.documents] },
        { dark, collapsed, active: "", space: "personal" },
      );
      if (active) recent.current[space] = active;
      switchSpace("personal");
      go("chat");
      limit(doc.id);
      if (!touchScreen()) requestAnimationFrame(() => input.current?.focus());
    });
  }
  const {
    status,
    transfer,
    missing,
    resourceBytes,
    version,
    update: offlineUpdate,
    retry: repair,
  } = useOffline(() => {
    if (!notice) return;
    showNotice(false);
    if (pendingPdf) {
      queuePdf(undefined);
      add(pendingPdf);
    }
  });
  const preparing = !!transfer || status === loading;
  const showProgress = notice && (!!transfer || status !== ready);

  function closeExamples() {
    pick(false);
    requestAnimationFrame(() => examplesButton.current?.focus({ preventScroll: true }));
  }
  async function commitReply({ next, example }: Reply) {
    const result = next.chats[0];
    await save(next);
    if (active) recent.current[space] = active;
    switchSpace(chatSpace(result));
    go("chat", result.id);
    limit(result.scope ?? "");
    if (!touchScreen())
      requestAnimationFrame(() => {
        if (example)
          thread.current
            ?.querySelector<HTMLButtonElement>(".cite, .pick, .choice-action, .more-examples")
            ?.focus({ preventScroll: true });
        else input.current?.focus();
      });
  }
  async function present(next: Library, example: boolean) {
    const result = { next, example };
    if (!demoMode.enabled || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      await commitReply(result);
      return;
    }
    read(undefined);
    expand(false);
    play(result);
  }
  function finishReply() {
    if (!reply) return;
    void run(async () => {
      try {
        await commitReply(reply);
      } finally {
        play(undefined);
      }
    });
  }
  function openPreferences() {
    menu(false);
    settings(true);
  }
  function demo(action: "chat" | "quote" | "tour" = "chat", scenario?: Scenario) {
    pick(false);
    void run(async () => {
      const sample = scenario ?? scenarios.find((s) => s.id === "scan")!;
      const { chat, documents } = await demonstration(data, sample);
      const turn = chat.turns[0];
      // The quick tour starts on the scan and leaves subsequent questions unscoped.
      if (!scenario) chat.scope = undefined;
      // Earlier chats can share the question and first source but cite different documents.
      const next = { ...data, documents, chats: [chat, ...data.chats] };
      if (action === "chat") return present(next, true);
      await save(next);
      switchSpace("examples");
      go("chat", chat.id);
      limit(chat.scope ?? "");
      if (action === "tour") tour(2);
      else if (action === "quote" && turn.source)
        open({ doc: documents.find((d) => d.id === turn.source!.id)!, hit: turn.source.hit });
    });
  }
  function ask(prompt = question, target = scope || undefined) {
    const text = prompt.trim();
    if (!text || reply) return;
    if (touchScreen()) input.current?.blur();
    void run(async () => {
      const turn = questionFor(
        files,
        text,
        target,
        !mixed && chat?.scope === target ? chat?.turns.at(-1) : undefined,
      );
      const next = {
        space: mixed ? undefined : space,
        id: chat?.id ?? crypto.randomUUID(),
        scope: target,
        turns: [...(chat?.turns ?? []), turn],
        updated: Date.now(),
      };
      const library = { ...data, chats: [next, ...data.chats.filter((c) => c.id !== next.id)] };
      await present(library, false);
    });
  }
  function chooseAnswer(index: number, choice?: Citation) {
    if (!chat || reply) return;
    const next = selectChoice(chat, index, choice);
    void run(async () => {
      await save({ ...data, chats: [next, ...data.chats.filter((c) => c.id !== chat.id)] });
      if (index === chat.turns.length - 1) limit(scopeFor(next));
      read(undefined);
      expand(false);
    });
  }

  function remove() {
    if (!confirmation) return;
    const next =
      confirmation === "all"
        ? { ...empty, revision: data.revision }
        : confirmation === "examples"
          ? resetExamples(data)
          : withoutDocument(data, confirmation.id);
    confirm(undefined);
    void run(async () => {
      const reset = confirmation === "all";
      const selected =
        next.chats.find((c) => c.id === recent.current.personal) ??
        next.chats.find((c) => chatSpace(c) === "personal");
      await save(
        next,
        reset
          ? { active: "", dark: false, collapsed: false }
          : { active: selected?.id ?? "", dark, collapsed, space: "personal" },
      );
      recent.current = {};
      switchSpace("personal");
      if (reset) {
        demoMode.change(false);
        theme(false);
        toggle(false);
      }
      select(selected?.id ?? "");
      if (confirmation === "examples" && selected) {
        go("chat", selected.id);
        limit(scopeFor(selected));
      } else go(next.documents.length || next.chats.length ? "docs" : "start");
    });
  }
  const light = icon(dark ? Sun : Moon, () => theme(!dark), "Сменить тему");
  const logo = <span aria-hidden="true" className="logo" />;
  const side = (
    <aside inert={!!job || !!busy}>
      <div className="row brand">
        {logo}Контекст{icon(drawer ? X : PanelLeft, () => (drawer ? menu(false) : toggle(true)), "Свернуть")}
      </div>
      <SpaceSwitch space={space} change={changeSpace} />
      <button className={start ? "new" : "plain"} onClick={newChat}>
        <Plus />
        Новый диалог
      </button>
      <button className={screen === "docs" ? "selected" : ""} onClick={() => go("docs")}>
        <Files />
        Документы{files.length > 0 && <small>{files.length}</small>}
      </button>
      <div className="history">
        {history.length > 0 && <div className="caption">История диалогов</div>}
        {history.map((c) => (
          <button
            key={c.id}
            title={c.turns[0].question}
            onClick={() => go("chat", c.id)}
            aria-current={screen === "chat" && active === c.id ? "page" : undefined}
            className={"chat-link " + (screen === "chat" && active === c.id ? "selected" : "")}
          >
            {c.turns[0].question}
          </button>
        ))}
      </div>
      <div className="bottom">
        <button onClick={openPreferences} aria-haspopup="dialog">
          <Settings /> Настройки
        </button>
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
      ? data.documents.reduce((sum, d) => sum + d.file.size + new Blob([JSON.stringify(d.pages)]).size, 0) +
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
          if (!f) return;
          if (status === ready) add(f);
          else {
            queuePdf(f);
            showNotice(true);
          }
        }}
      />
      {picking && <ScenarioPicker close={closeExamples} choose={(scenario) => demo("chat", scenario)} />}
      {preferencesOpen && (
        <PreferencesDialog
          enabled={demoMode.enabled}
          change={(value) => {
            demoMode.change(value);
            if (!value) finishReply();
          }}
          close={() => settings(false)}
        />
      )}
      {drawer && (
        <Modal name="Меню" close={() => menu(false)} kind="drawer">
          {side}
        </Modal>
      )}
      {!small &&
        !wide &&
        (rail ? (
          <nav inert={!!job || !!busy}>
            {logo}
            {icon(PanelLeft, () => (source ? menu(true) : toggle(false)), "Меню")}
            {icon(Plus, newChat, "Новый диалог", start ? "selected" : "")}
            {icon(Files, () => go("docs"), "Документы")}
            <div className="bottom">
              {icon(Settings, openPreferences, "Настройки")}
              {icon(HardDrive, () => go("settings"), "Хранилище")}
              {light}
            </div>
          </nav>
        ) : (
          side
        ))}
      <main hidden={!!modalReader} inert={!!busy && !job}>
        <header>
          {small && icon(Menu, () => menu(true), "Меню", "", !!job)}
          {small ? (
            <div className="mobbrand">
              {logo}
              {samples && view === "chat" ? "Примеры" : "Контекст"}
            </div>
          ) : (
            <b>
              {job
                ? "Добавление PDF"
                : {
                    start: "Новый диалог",
                    docs: "Документы",
                    settings: "Хранилище",
                    chat: samples ? "Диалог · Примеры" : "Диалог",
                  }[view]}
            </b>
          )}
          <button
            ref={badge}
            className="status"
            title={transfer ? "Загрузка ресурсов" : status}
            aria-haspopup={preparing || status === idle ? "dialog" : undefined}
            disabled={!!job}
            onClick={() => (preparing || status === idle ? showNotice(true) : go("settings"))}
          >
            {status === idle ? <Download aria-hidden="true" /> : <i />}
            {transfer
              ? "Загрузка · " + percentOf(transfer) + "%"
              : status === ready
                ? "Доступно офлайн"
                : preparing
                  ? "Проверка…"
                  : status === idle
                    ? "Офлайн-режим"
                    : "Нет кеша"}
          </button>
          {(!rail || small) && light}
        </header>
        {demoMode.enabled && !job && !step && (
          <button className="demo-banner" onClick={openPreferences} aria-haspopup="dialog">
            <Play aria-hidden="true" /> Демо · задержка имитируется <Settings aria-hidden="true" />
          </button>
        )}
        {mode === "session" && (
          <div className="temporary" role="status">
            Временный режим. Данные исчезнут при закрытии вкладки.
          </div>
        )}
        <section
          key={job ? "processing" : view}
          ref={thread}
          className={demoMode.enabled && view === "chat" && !job && !step ? "demo-chat" : undefined}
        >
          {job ? (
            <Processing job={job} cancel={() => job.controller.abort()} />
          ) : start ? (
            <Start upload={upload} example={() => demo()} quote={() => demo("quote")} />
          ) : view === "docs" ? (
            <Documents
              key={space}
              space={space}
              change={small || rail ? changeSpace : undefined}
              reset={() => confirm("examples")}
              files={files}
              upload={upload}
              open={open}
              remove={confirm}
              example={samples ? () => pick(true) : () => demo()}
            />
          ) : view === "settings" ? (
            <Archive
              status={status}
              resourceBytes={resourceBytes}
              transfer={transfer}
              missing={missing}
              version={version}
              update={offlineUpdate}
              retry={status === idle ? () => showNotice(true) : repair}
              bytes={bytes}
              clear={() => confirm("all")}
              temporary={mode === "session"}
            >
              <DataTools
                temporary={mode === "session"}
                data={data}
                preferences={preferences}
                run={run}
                restore={restore}
              />
            </Archive>
          ) : (
            <div className="thread" aria-live="polite">
              {!chat && !reply && (
                <div className="empty">
                  <h2>Задайте вопрос</h2>
                  <p>Используйте слова из документа. Нажмите на цитату, чтобы сверить ответ с оригиналом.</p>
                  {current && (
                    <button className="outline" onClick={(e) => open({ doc: current }, e.currentTarget)}>
                      <Files />
                      {current.file.name}
                    </button>
                  )}
                  {files
                    .filter((d) => d.prompt && (!current || current === d))
                    .map((d) => (
                      <button key={d.id} onClick={() => ask(d.prompt, d.id)}>
                        <MessageSquare />
                        {d.prompt}
                      </button>
                    ))}
                  <button className="more-examples" ref={examplesButton} onClick={() => pick(true)}>
                    <Files /> Примеры вопросов
                  </button>
                </div>
              )}
              {mixed && (
                <p className="legacy-note">
                  В старом диалоге есть ссылки на примеры. Новые вопросы ищут только по вашим PDF.
                </p>
              )}
              {chat?.turns.map((turn, j) => (
                <Message
                  key={chat.id + "-" + j}
                  turn={turn}
                  choose={(choice) => chooseAnswer(j, choice)}
                  revise={
                    !reply && !question.trim()
                      ? () => {
                          edit(turn.question);
                          input.current?.focus();
                        }
                      : undefined
                  }
                  identifyExamples={mixed}
                  documents={mixed ? data.documents : files}
                  open={open}
                  thumbnail={status === ready ? thumbnail : localThumbnail}
                />
              ))}
              {reply && (
                <AnswerPlayback
                  turn={reply.next.chats[0].turns.at(-1)!}
                  finish={finishReply}
                  cancel={() => {
                    play(undefined);
                    if (!touchScreen()) requestAnimationFrame(() => input.current?.focus());
                  }}
                />
              )}
              {!reply && chat && samples && (
                <button className="more-examples" ref={examplesButton} onClick={() => pick(true)}>
                  <Files /> Другие примеры
                </button>
              )}
            </div>
          )}
        </section>
        {!job && view === "chat" && (
          <form
            inert={!!reply}
            onSubmit={(e) => {
              e.preventDefault();
              ask();
            }}
          >
            <input
              ref={input}
              aria-label="Вопрос по PDF"
              enterKeyHint="send"
              autoComplete="off"
              placeholder="Задайте вопрос по документам"
              value={reply ? "" : question}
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
                <option value="">{samples ? "Все примеры" : "Все документы"}</option>
                {files.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.file.name}
                  </option>
                ))}
              </select>
              <button
                aria-label="Найти ответ"
                disabled={!!reply || !question.trim() || !!busy}
                className="send"
              >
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
          small={small}
          wide={wide}
          expand={() => expand(!wide)}
          close={close}
        />
      )}
      {busy && !job && (
        <div className="toast" role="status">
          <LoaderCircle />
          <span>{busy}</span>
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
      {showProgress && (
        <Modal name="Подготовка к работе без сети" kind="download" close={dismissDownload}>
          <Preparation
            status={status}
            transfer={transfer}
            retry={repair}
            close={dismissDownload}
            pending={!!pendingPdf}
            continueOnline={
              pendingPdf && !preparing && status !== idle
                ? () => {
                    dismissDownload();
                    add(pendingPdf);
                  }
                : undefined
            }
          />
        </Modal>
      )}
      {confirmation && (
        <Modal name="Удаление" close={() => confirm(undefined)}>
          <h3>
            {confirmation === "all"
              ? "Удалить документы и диалоги?"
              : confirmation === "examples"
                ? "Сбросить примеры?"
                : "Удалить " + confirmation.file.name + "?"}
          </h3>
          <p>
            {confirmation === "all"
              ? "Свои PDF, примеры, все диалоги и настройки будут удалены. Ресурсы для работы без сети останутся."
              : confirmation === "examples"
                ? "Удалятся примеры, их диалоги и ссылки на них в старых ответах. Ваши PDF, их текст и личная история сохранятся. Примеры можно открыть заново."
                : "Файл и связанные ответы будут удалены."}{" "}
            Отменить удаление нельзя.
          </p>
          <div className="row">
            <button onClick={() => confirm(undefined)}>Отмена</button>
            <button className="danger" onClick={remove}>
              {confirmation === "examples" ? "Сбросить" : "Удалить"}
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
              demo("tour");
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
