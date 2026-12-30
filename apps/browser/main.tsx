import { UploadReport, type UploadReportItem } from "@context/ui/upload-report";
import { ScopeDialog } from "./scope-dialog";
import {
  selected as chatSelection,
  restrict,
  matches,
  fileLabels,
  type Draft,
  type Selection,
} from "./scope";
import { History } from "./history";
import type { HistoryChange } from "@context/ui/history";
import { Header, Navigation, Sidebar, Spinner } from "@context/ui/workspace";
import { Toast, Alert, Tooltip } from "@context/ui/feedback";
import { Input, Select } from "@context/ui/fields";
import { Removal } from "./removal";
import { Action, Button, IconAction } from "@context/ui/button";
import {
  AddIcon,
  CloseIcon,
  DarkThemeIcon,
  DownloadIcon,
  LightThemeIcon,
  MenuIcon,
  SendIcon,
} from "@context/ui/icons";
import { belongsTo, chatSpace, references, initialSelection, resetExamples, type Space } from "./spaces";
import { AnswerPlayback, PreferencesDialog, useDemoMode } from "./playback";
import { demonstration } from "./demo";
import { scenarios, type Scenario } from "./scenarios";
import { ScenarioPicker } from "./scenario-picker";
import { DataTools } from "./data-tools";
import { createRoot } from "react-dom/client";
import { useId, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  PanelLeft,
  Files,
  HardDrive,
  Settings,
  Play,
  MessageSquare,
  FolderOpen,
  HelpCircle,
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
import { Message, Archive, Documents, SpaceSwitch, Modal, Coach, ready, ExampleActions } from "./controls";
import "./style.css";

type ImportTask = UploadReportItem & { file: File };
const mobile = matchMedia("(max-width:900px)");
function touchScreen() {
  return mobile.matches || matchMedia("(pointer: coarse)").matches;
}
function watch(fn: () => void) {
  mobile.addEventListener("change", fn);
  return () => mobile.removeEventListener("change", fn);
}
function icon(I: LucideIcon, fn: () => void, label: string, disabled = false, expanded?: boolean) {
  return (
    <Tooltip
      text={label}
      describe={false}
      trigger={
        <IconAction
          type="button"
          className="icon"
          aria-expanded={expanded}
          aria-haspopup={I === MenuIcon ? "dialog" : undefined}
          disabled={disabled}
          label={label}
          onClick={fn}
        >
          <I />
        </IconAction>
      }
    />
  );
}
type Screen = "start" | "chat" | "docs" | "settings";
type Reply = { next: Library; example: boolean };
function App() {
  const demoMode = useDemoMode();
  const [preferencesOpen, settings] = useState(false);
  const [reply, play] = useState<Reply>();
  const [notice, showNotice] = useState(false);
  const [pendingPdf, queuePdf] = useState<File[]>();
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
  const main = useRef<HTMLElement>(null);
  const focusWorkspace = useRef(false);
  const [retry, setRetry] = useState<ImportTask>();
  const [report, setReport] = useState<ImportTask[]>([]);
  const importing = useRef(false);
  const [error, warn] = useState("");
  const [confirmation, confirm] = useState<DocumentItem | "all" | "examples">();
  const [question, edit] = useState("");
  const [selection, setSelection] = useState<Selection>({ ids: [] });
  const [scopeOpen, pickScope] = useState(false);
  const [drafts] = useState(() => new Map<string, Draft>());
  function forgetChat(id: string) {
    for (const group of ["personal", "examples"]) drafts.delete(group + "/" + id);
  }
  const file = useRef<HTMLInputElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const examplesButton = useRef<HTMLButtonElement>(null);
  const origin = useRef<{
    target?: HTMLElement;
    top?: number;
    offset?: number;
    width?: number;
    height?: number;
  }>(null);
  const returning = useRef(false);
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
  const { ids, review } = useMemo(() => restrict(selection, files), [selection, files]);
  // Keep the search index for this particular subset across follow-up questions.
  const subset = useMemo(() => {
    if (ids.length < 2) return files;
    const include = new Set(ids);
    return files.filter((doc) => include.has(doc.id));
  }, [files, ids]);
  const multiKey = useId();
  const pickerKey = useId();
  const names = useMemo(() => fileLabels(files), [files]);
  const scope = ids.length === 1 ? ids[0] : "";
  const current = files.find((d) => d.id === scope);
  const draftKey = space + "/" + active;
  function changeSelection(next: string[]) {
    setSelection({ ids: next });
    pickScope(false);
  }
  function askFile(doc: DocumentItem) {
    go("chat", "", belongsTo(doc.id));
    changeSelection([doc.id]);
    requestAnimationFrame(() => {
      if (!touchScreen()) input.current?.focus();
      else main.current?.focus({ preventScroll: true });
    });
  }
  const start = view === "start";
  useLayoutEffect(() => {
    // A successful restore or removal can replace the entire list, including its trigger.
    if (focusWorkspace.current && !busy && !confirmation) {
      focusWorkspace.current = false;
      if (document.activeElement === document.body) main.current?.focus({ preventScroll: true });
    }
  }, [busy, confirmation]);
  function dismissDownload() {
    showNotice(false);
    queuePdf(undefined);
    badge.current?.focus({ preventScroll: true });
  }
  const rail = !!source || collapsed;
  useEffect(() => {
    if (!drawer) return;
    return watch(() => {
      menu(false);
      requestAnimationFrame(() => main.current?.focus({ preventScroll: true }));
    });
  }, [drawer]);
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
          setSelection(chatSelection(selected));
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
  const visibleTurns = chat?.turns;
  useLayoutEffect(() => {
    if (thread.current && view === "chat") {
      const overview = !reply && visibleTurns?.length === 1 && visibleTurns[0].additionalSources?.length;
      const panel = thread.current;
      if ((demoMode.enabled || visibleTurns?.at(-1)?.choices) && !step) {
        const last = panel.querySelector<HTMLElement>(".message:last-of-type");
        if (last) {
          const top = last.getBoundingClientRect().top - panel.getBoundingClientRect().top;
          panel.scrollTop += top - 24;
          return;
        }
      }
      panel.scrollTop = overview ? 0 : panel.scrollHeight;
    }
  }, [visibleTurns, view, reply, demoMode.enabled, step]);
  function close() {
    returning.current = true;
    read(undefined);
    expand(false);
  }
  useLayoutEffect(() => {
    if (source || !returning.current) return;
    returning.current = false;
    const saved = origin.current;
    origin.current = null;
    const panel = thread.current;
    const target = saved?.target?.isConnected
      ? saved.target
      : (panel?.querySelector<HTMLElement>(".cite, .quote") ?? main.current);
    if (panel && saved?.top !== undefined) {
      panel.scrollTop = saved.top;
      if (
        target &&
        panel.contains(target) &&
        saved.offset !== undefined &&
        (saved.width !== panel.clientWidth || saved.height !== panel.clientHeight)
      ) {
        // A side panel or a viewport change can reflow all the earlier answers.
        const bounds = target.getBoundingClientRect();
        const offset = Math.max(0, Math.min(saved.offset, panel.clientHeight - bounds.height));
        panel.scrollTop += bounds.top - panel.getBoundingClientRect().top - offset;
      }
    }
    target?.focus({ preventScroll: true });
  }, [source]);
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
    // WebKit may leave the composer active after a tap. Save the actual opener
    // and its position before hiding or narrowing the chat.
    const panel = thread.current;
    origin.current =
      panel && trigger && panel.contains(trigger)
        ? {
            target: trigger,
            top: panel.scrollTop,
            width: panel.clientWidth,
            height: panel.clientHeight,
            offset: trigger.getBoundingClientRect().top - panel.getBoundingClientRect().top,
          }
        : { target: trigger };
    read(s);
    expand(false);
  }
  function go(s: Screen, id = "", group = space, remember = true) {
    if (remember && screen === "chat") {
      drafts.set(draftKey, { text: question, selection });
    }
    const saved = s === "chat" ? drafts.get(group + "/" + id) : undefined;
    pickScope(false);
    play(undefined);
    set(s);
    showNotice(false);
    if (s === "chat" || s === "start") select(id);
    read(undefined);
    expand(false);
    menu(false);
    tour(0);
    edit(saved?.text ?? "");
    setSelection(saved?.selection ?? chatSelection(data.chats.find((c) => c.id === id)));
    setRetry(undefined);
    warn("");
  }
  function changeSpace(group: Space, showFiles = false) {
    if (group === space) return;
    recent.current[space] = active;
    const chats = data.chats.filter((c) => chatSpace(c) === group);
    const previous =
      recent.current[group] === "" && drafts.has(group + "/")
        ? undefined
        : (chats.find((c) => c.id === recent.current[group]) ?? chats[0]);
    switchSpace(group);
    go(
      showFiles ||
        screen === "docs" ||
        (!previous && !data.documents.some((doc) => belongsTo(doc.id) === group))
        ? "docs"
        : "chat",
      previous?.id,
      group,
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
  async function run(task: () => Promise<void>, fromConfirmation = false) {
    if (busy) {
      if (fromConfirmation) throw new StorageIssue("Дождитесь окончания обработки.");
      return;
    }
    load("Обработка…");
    setRetry(undefined);
    warn("");
    try {
      await task();
      if (fromConfirmation) focusWorkspace.current = true;
    } catch (e) {
      if (fromConfirmation) throw e;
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
  async function save(next: Library, preferences?: Preferences, previous = data) {
    if (mode === "session") {
      const result = { ...next, revision: previous.revision + 1 };
      update(result);
      return result;
    }
    try {
      const result = await saveLibrary(
        previous,
        next,
        preferences ?? {
          dark,
          collapsed,
          active: next.chats[0]?.id ?? "",
          space: next.chats.length ? chatSpace(next.chats[0]) : space,
        },
      );
      update(result);
      return result;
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
    drafts.clear();
    setReport([]);
    go(selected ? "chat" : copy.documents.length ? "docs" : "start", selected?.id, group, false);
    setSelection(chatSelection(selected));
  }
  function upload() {
    file.current?.click();
  }
  function add(files: File[]) {
    importFiles(
      files.map((file) => ({
        operation: crypto.randomUUID(),
        file,
        name: file.name,
        state: "waiting",
        message: "В очереди",
      })),
    );
  }
  function importFiles(tasks: ImportTask[], operation?: string) {
    if (importing.current || busy) return;
    importing.current = true;
    void run(async () => {
      let library = data;
      const batch = tasks.length > 1;
      const controller = new AbortController();
      let rows = tasks;
      const change = (task: ImportTask, state: ImportTask["state"], message: string) => {
        rows = rows.map((row) =>
          row.operation === task.operation ? { ...row, state, message, retryable: state === "failed" } : row,
        );
        if (batch) setReport(rows);
      };
      if (!batch) setReport([]);
      for (const task of tasks) {
        if (operation ? task.operation !== operation || task.state !== "failed" : task.state !== "waiting")
          continue;
        if (controller.signal.aborted) {
          change(task, "failed", "Отменено");
          continue;
        }
        change(task, "active", "Обработка…");
        setJob({ controller, name: task.name, started: Date.now() });
        try {
          const result = await ingest(
            task.file,
            (page) => setJob((current) => current && { ...current, page }),
            controller.signal,
          );
          controller.signal.throwIfAborted();
          const doc = { ...result, id: task.operation };
          // Each successful file advances the revision. A retry only processes its own operation.
          library = await save(
            { ...library, documents: [doc, ...library.documents] },
            { dark, collapsed, active: "", space: "personal" },
            library,
          );
          change(task, "accepted", "Сохранён");
        } catch (error) {
          const issue = controller.signal.aborted
            ? new PdfIssue("Обработка отменена. Файл не сохранён.")
            : error;
          if (!batch) {
            setRetry(task);
            throw issue;
          }
          change(
            task,
            "failed",
            issue instanceof PdfIssue || issue instanceof StorageIssue
              ? issue.message
              : "Не удалось обработать файл",
          );
        } finally {
          setJob(undefined);
        }
      }
      if (library === data) return;
      if (active) recent.current[space] = active;
      switchSpace("personal");
      go("chat", "", "personal");
      changeSelection(
        rows
          .filter(
            (row) => row.state === "accepted" && library.documents.some((doc) => doc.id === row.operation),
          )
          .map((row) => row.operation),
      );
      if (!touchScreen()) requestAnimationFrame(() => input.current?.focus());
    }).finally(() => {
      importing.current = false;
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
    if (!example) drafts.delete(draftKey);
    go("chat", result.id, chatSpace(result), example);
    setSelection(chatSelection(result));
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
      go("chat", chat.id, "examples");
      setSelection(chatSelection(chat));
      if (action === "tour") tour(2);
      else if (action === "quote" && turn.source)
        open({ doc: documents.find((d) => d.id === turn.source!.id)!, hit: turn.source.hit });
    });
  }
  function ask(prompt = question, target?: string) {
    const text = prompt.trim();
    const chosen = target ? [target] : ids;
    if (!text || reply || review || (target && !files.some((doc) => doc.id === target))) return;
    if (touchScreen()) input.current?.blur();
    void run(async () => {
      const single = chosen.length === 1 ? chosen[0] : undefined;
      const multiple = chosen.length > 1 ? chosen : undefined;
      const turn = questionFor(
        multiple ? subset : files,
        text,
        single,
        !mixed && matches(chat, chosen) ? chat?.turns.at(-1) : undefined,
      );
      if (multiple && !turn.source) turn.searchedIds = multiple;
      const next = {
        space: mixed ? undefined : space,
        id: chat?.id ?? crypto.randomUUID(),
        title: chat?.title,
        scope: single,
        scopeIds: multiple,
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
      if (index === chat.turns.length - 1) setSelection(chatSelection(next));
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
    return run(async () => {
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
      setReport([]);
      if (reset) drafts.clear();
      else {
        for (const row of data.chats) if (!next.chats.some((item) => item.id === row.id)) forgetChat(row.id);
        if (confirmation === "examples") drafts.delete("examples/");
        for (const draft of drafts.values()) draft.selection = restrict(draft.selection, next.documents);
      }
      select(selected?.id ?? "");
      if (confirmation === "examples" && selected) {
        go("chat", selected.id, "personal", false);
        if (!drafts.has("personal/" + selected.id)) setSelection(chatSelection(selected));
      } else go(next.documents.length || next.chats.length ? "docs" : "start", "", "personal", false);
    }, true);
  }
  const light = icon(dark ? LightThemeIcon : DarkThemeIcon, () => theme(!dark), "Сменить тему");
  const logo = <span aria-hidden="true" className="logo" />;
  async function changeHistory(command: HistoryChange) {
    const { id } = command;
    if (command.kind === "rename") {
      const chats = data.chats.map((c) => (c.id === id ? { ...c, title: command.title } : c));
      await save({ ...data, chats }, preferences);
      return;
    }
    const chats = data.chats.filter((c) => c.id !== id);
    await save({ ...data, chats }, { ...preferences, active: active === id ? "" : active });
    if (id === active) {
      if (view === "chat") go("chat");
      else select("");
    }
    if (recent.current[space] === id) delete recent.current[space];
    forgetChat(id);
    if (history.length === 1 || (drawer && id === active && view === "chat")) {
      requestAnimationFrame(() => {
        const drawerButton = document.querySelector<HTMLElement>(
          ".web .drawer[open] .kui-sidebar-brand button",
        );
        (drawerButton ?? main.current)?.focus({ preventScroll: true });
      });
    }
  }
  function sidebar(mode: "full" | "drawer" | "rail") {
    const compact = mode === "rail";
    const overlay = mode === "drawer";
    function entry(Icon: LucideIcon, label: string, action: () => void, current = false, count?: number) {
      const control = (
        <Action
          aria-label={compact ? label : undefined}
          aria-current={current ? "page" : undefined}
          onClick={action}
          aria-haspopup={action === openPreferences ? "dialog" : undefined}
        >
          <Icon aria-hidden />
          {!compact && label}
          {!compact && !!count && <small>{count}</small>}
        </Action>
      );
      return compact ? <Tooltip text={label} describe={false} trigger={control} /> : control;
    }
    const help = () => {
      go("start");
      tour(1);
    };
    return (
      <Sidebar
        aria-label="Рабочее пространство"
        mode={mode}
        inert={!!job || !!busy}
        brand={
          <span>
            {logo}
            {!compact && "Контекст"}
          </span>
        }
        toggle={icon(
          overlay ? CloseIcon : PanelLeft,
          () => {
            if (overlay) menu(false);
            else if (source) menu(true);
            else toggle(!collapsed);
          },
          overlay ? "Закрыть меню" : compact ? "Меню" : "Свернуть",
          false,
          !compact,
        )}
        navigation={
          <>
            {!compact && <SpaceSwitch space={space} change={changeSpace} />}
            <Navigation label="Основная навигация">
              {entry(AddIcon, "Новый диалог", newChat, start || (!active && view === "chat"))}
              {entry(Files, "Документы", () => go("docs"), view === "docs", files.length)}
            </Navigation>
          </>
        }
        footer={
          <>
            {entry(Settings, "Настройки", openPreferences)}
            {entry(HardDrive, "Хранилище", () => go("settings"), view === "settings")}
            {entry(HelpCircle, "Как это работает", help)}
            {compact && light}
          </>
        }
      >
        {history.length > 0 && (
          <History
            key={space}
            chats={history}
            current={view === "chat" ? active : undefined}
            select={(id) => go("chat", id)}
            disabled={!!reply || !!busy}
            change={changeHistory}
          />
        )}
      </Sidebar>
    );
  }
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
      {!modalReader && !job && !busy && (
        <a href="#web-content" className="skip-content">
          К содержимому
        </a>
      )}
      <input
        hidden
        aria-label="PDF · до 10 страниц и 15 МБ"
        ref={file}
        type="file"
        multiple
        accept=".pdf,application/pdf"
        disabled={!!busy}
        onChange={(e) => {
          const f = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (!f.length) return;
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
          {sidebar("drawer")}
        </Modal>
      )}
      {!small && !wide && sidebar(rail ? "rail" : "full")}
      <main id="web-content" ref={main} tabIndex={-1} hidden={!!modalReader} inert={!!busy && !job}>
        <Header>
          {small && icon(MenuIcon, () => menu(true), "Меню", !!job, drawer)}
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
          <Tooltip
            text={transfer ? "Загрузка ресурсов" : status}
            trigger={
              <Action
                ref={badge}
                className="status"
                aria-haspopup={preparing || status === idle ? "dialog" : undefined}
                disabled={!!job}
                onClick={() => (preparing || status === idle ? showNotice(true) : go("settings"))}
              >
                {status === idle ? (
                  <DownloadIcon aria-hidden="true" />
                ) : preparing ? (
                  <Spinner aria-hidden />
                ) : (
                  <i />
                )}
                {transfer
                  ? "Загрузка · " + percentOf(transfer) + "%"
                  : status === ready
                    ? "Доступно офлайн"
                    : preparing
                      ? "Проверка…"
                      : status === idle
                        ? "Офлайн-режим"
                        : "Нет кеша"}
              </Action>
            }
          />
          {(!rail || small) && light}
        </Header>
        {demoMode.enabled && !job && !step && (
          <Action className="demo-banner" onClick={openPreferences} aria-haspopup="dialog">
            <Play aria-hidden="true" /> Постепенный показ ответа <Settings aria-hidden="true" />
          </Action>
        )}
        {mode === "session" && (
          <Alert className="temporary" tone="warning">
            Временный режим. Данные исчезнут при закрытии вкладки.
          </Alert>
        )}
        {report.length > 0 && (!samples || !!job) && (
          <UploadReport
            rows={report}
            busy={!!job || !!busy}
            dismiss={() => setReport([])}
            retry={(id) => importFiles(report, id)}
          />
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
              space={space}
              change={small || rail ? changeSpace : undefined}
              reset={() => confirm("examples")}
              files={files}
              upload={upload}
              open={open}
              ask={askFile}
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
                    <Button
                      variant="outline"
                      className="outline"
                      onClick={(e) => open({ doc: current }, e.currentTarget)}
                    >
                      <Files />
                      {current.file.name}
                    </Button>
                  )}
                  {files
                    .filter((d) => d.prompt && !review && (!ids.length || ids.includes(d.id)))
                    .map((d) => (
                      <Action key={d.id} onClick={() => ask(d.prompt, d.id)}>
                        <MessageSquare />
                        {d.prompt}
                      </Action>
                    ))}
                  <Action className="more-examples" ref={examplesButton} onClick={() => pick(true)}>
                    <Files /> Примеры вопросов
                  </Action>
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
                <ExampleActions
                  trigger={examplesButton}
                  more={() => pick(true)}
                  personal={() => changeSpace("personal", true)}
                />
              )}
            </div>
          )}
        </section>
        {!job && view === "chat" && (
          <form
            className="kui-group"
            data-embedded=""
            aria-busy={!!reply}
            inert={!!reply}
            onSubmit={(e) => {
              e.preventDefault();
              ask();
            }}
          >
            {review && (
              <div className="scope-alert" role="alert">
                Выбранный файл недоступен.{" "}
                <Action type="button" onClick={() => pickScope(true)}>
                  Уточнить выбор
                </Action>
              </div>
            )}
            <Input
              embedded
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
                <IconAction type="button" className="icon" label="Добавить PDF" onClick={upload}>
                  <AddIcon />
                </IconAction>
              }
              <IconAction
                type="button"
                className="icon scope-button"
                label="Выбрать документы"
                aria-haspopup="dialog"
                onClick={() => pickScope(true)}
              >
                <FolderOpen />
              </IconAction>
              <Select
                embedded
                aria-label="Область поиска"
                value={review || ids.length > 1 ? multiKey : scope}
                onChange={(e) => {
                  if (e.target.value === pickerKey) pickScope(true);
                  else changeSelection(e.target.value ? [e.target.value] : []);
                }}
              >
                {(review || ids.length > 1) && (
                  <option value={multiKey} disabled>
                    {review ? "Уточнить выбор" : "Выбрано · " + ids.length}
                  </option>
                )}
                <option value="">{samples ? "Все примеры" : "Все документы"}</option>
                {files.length > 1 && <option value={pickerKey}>Выбрать несколько…</option>}
                {files.map((d, i) => (
                  <option key={d.id} value={d.id}>
                    {names[i]}
                  </option>
                ))}
              </Select>
              <IconAction
                type="submit"
                label="Найти ответ"
                busy={!!reply}
                disabled={!question.trim() || !!busy || !!review}
                className="send"
              >
                <SendIcon />
              </IconAction>
            </div>
          </form>
        )}
      </main>
      {scopeOpen && (
        <ScopeDialog
          files={files}
          ids={ids}
          apply={changeSelection}
          close={() => pickScope(false)}
          samples={samples}
        />
      )}
      {source && (
        <Reader
          key={source.doc.id + "-" + source.hit?.page + "-" + source.hit?.quote}
          {...source}
          ask={!source.hit && belongsTo(source.doc.id) === space ? () => askFile(source.doc) : undefined}
          small={small}
          wide={wide}
          expand={() => expand(!wide)}
          close={close}
        />
      )}
      {busy && !job && (
        <Toast tone="loading" className="web-toast">
          {busy}
        </Toast>
      )}
      {error && !busy && (
        <Toast
          tone="error"
          className="web-toast"
          actions={
            <IconAction
              className="icon"
              label="Скрыть ошибку"
              onClick={() => {
                setRetry(undefined);
                warn("");
              }}
            >
              <CloseIcon />
            </IconAction>
          }
        >
          {error}
          {retry && (
            <Action className="job-action" onClick={() => importFiles([{ ...retry, state: "waiting" }])}>
              Повторить
            </Action>
          )}
        </Toast>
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
      {confirmation && <Removal target={confirmation} close={() => confirm(undefined)} remove={remove} />}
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
