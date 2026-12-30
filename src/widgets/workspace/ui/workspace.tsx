"use client";

import { LibrarySwitch, useLibrarySpace, type LibrarySpace } from "@/entities/document";
import { Sidebar, Navigation, Header, HistoryItem } from "@/shared/ui/workspace";
import { HistoryMenu, type HistoryChange } from "@context/ui/history";
import { Tooltip } from "@/shared/ui/feedback";
import { DialogSurface } from "@/shared/ui/dialog";
import { Action, Button } from "@/shared/ui/button";
import { CloseIcon, MenuIcon, SearchIcon } from "@/shared/ui/icons";
import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  UserRound,
  ChevronRight,
  History,
  ChartNoAxesColumn,
  Files,
  PanelLeftClose,
  PanelLeftOpen,
  SquarePen,
} from "lucide-react";
import type { ChatSummary } from "@/entities/chat";
import { Mark } from "@/shared/ui/context/brand";

import { ThemeToggle } from "@/shared/ui/context/theme-toggle";
import { rememberConversation } from "@/widgets/workspace/ui/conversation";
import { HistoryDialog } from "@/widgets/workspace/ui/history";
import { useHistory } from "../model/use-history";

type Props = {
  space?: LibrarySpace | "legacy";
  switchLibrary?: (space: LibrarySpace) => void;
  reading?: boolean;
  mobileTitle?: ReactNode;
  current?: string;
  busy?: boolean;
  select?: (id: string | null) => void;
  renamed?: (name: string) => void;
  children: ReactNode;
};

function groups(rows: ChatSummary[]) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  return Object.entries(
    Object.groupBy(rows, (r) => {
      const date = new Date(r.updatedAt);
      return date >= today ? "Сегодня" : date >= yesterday ? "Вчера" : "Ранее";
    }),
  );
}

export function Workspace({
  space,
  switchLibrary,
  reading,
  mobileTitle,
  current,
  busy,
  select,
  renamed,
  children,
}: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const reader = pathname.startsWith("/documents/");
  const [rail, setRail] = useState(false);
  const [history, setHistory] = useState(false);
  const [menu, setMenu] = useState(false);
  const library = useLibrarySpace();
  const section = space ?? library;
  const { rows: data, error, refresh, hasMore, loading, more } = useHistory("", section);
  const titles = new Map<string, number>();
  for (const row of data ?? []) titles.set(row.title, (titles.get(row.title) ?? 0) + 1);
  const wasBusy = useRef(busy);
  useEffect(() => {
    if (wasBusy.current && !busy) refresh();
    wasBusy.current = busy;
  }, [busy, refresh]);

  useEffect(() => {
    const media = matchMedia("(min-width: 64rem)");
    function resize() {
      if (media.matches) setMenu(false);
      setRail(localStorage.getItem("context-rail") === "1");
    }
    resize();
    media.addEventListener("change", resize);
    return () => media.removeEventListener("change", resize);
  }, []);

  function go(id: string | null) {
    setMenu(false);
    setHistory(false);
    if (select) select(id);
    else {
      rememberConversation(id);
      router.push("/chat");
    }
  }

  function search() {
    setMenu(false);
    setHistory(true);
  }

  async function changeHistory(command: HistoryChange) {
    const response = await fetch(
      "/api/chats/" + encodeURIComponent(command.id),
      command.kind === "rename"
        ? {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ title: command.title }),
          }
        : { method: "DELETE" },
    );
    if (!response.ok && !(command.kind === "delete" && response.status === 404)) throw new Error();
    refresh();
    if (current === command.id) {
      if (command.kind === "rename") renamed?.(command.title);
      else go(null);
    }
  }

  useEffect(() => {
    function key(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || busy || document.querySelector("dialog[open]")) return;
      if (event.key.toLowerCase() === "k" || event.code === "KeyK") {
        event.preventDefault();
        search();
      } else if (event.code === "KeyN") {
        event.preventDefault();
        go(null);
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  function sidebar(mobile: boolean) {
    const compact = !mobile && (rail || !!reading);
    const toggleLabel = mobile ? "Закрыть меню" : compact ? "Развернуть историю" : "Свернуть историю";
    return (
      <Sidebar
        mode={mobile ? "drawer" : compact ? "rail" : "full"}
        className="workspace-side"
        data-sidebar={mobile ? undefined : "sidebar"}
        data-rail={compact}
        aria-label="Рабочее пространство"
        brand={
          <Link
            href="/chat"
            aria-label="Контекст · Чат"
            className="flex items-center gap-2"
            onClick={() => setMenu(false)}
          >
            <Mark />
            {!compact && "Контекст"}
          </Link>
        }
        toggle={
          <Tooltip
            text={toggleLabel}
            describe={false}
            trigger={
              <Button
                size="icon"
                variant="ghost"
                aria-label={toggleLabel}
                aria-expanded={!compact}
                onClick={() => {
                  if (mobile) return setMenu(false);
                  if (reading) return setMenu(true);
                  localStorage.setItem("context-rail", rail ? "0" : "1");
                  setRail(!rail);
                }}
              >
                {mobile ? <CloseIcon /> : compact ? <PanelLeftOpen /> : <PanelLeftClose />}
              </Button>
            }
          />
        }
        navigation={
          <>
            {!compact && switchLibrary && space && space !== "legacy" && (
              <LibrarySwitch
                space={space}
                disabled={busy}
                change={(next) => {
                  setMenu(false);
                  switchLibrary(next);
                }}
              />
            )}
            <Navigation label="Основная навигация">
              <Tooltip
                text="Новый диалог"
                trigger={
                  <Button
                    variant="secondary"
                    disabled={busy}
                    aria-label={compact ? "Новый диалог" : undefined}
                    onClick={() => go(null)}
                  >
                    <SquarePen />
                    {!compact && <>Новый диалог{!mobile && <kbd aria-hidden="true">⌘ N</kbd>}</>}
                  </Button>
                }
              />
              <Tooltip
                text="Поиск по истории и файлам"
                trigger={
                  <Button
                    variant="ghost"
                    aria-label={compact ? "Поиск по истории диалогов" : undefined}
                    disabled={busy}
                    onClick={() => search()}
                  >
                    <SearchIcon />
                    {!compact && (
                      <>
                        Поиск<span className="sr-only"> по истории диалогов</span>
                        {!mobile && <kbd aria-hidden="true">⌘ K</kbd>}
                      </>
                    )}
                  </Button>
                }
              />
              {(
                [
                  ["/documents", "Документы", Files],
                  ["/expenses", "Расходы", ChartNoAxesColumn],
                ] as const
              ).map(([url, name, Icon]) => (
                <Tooltip
                  text={name}
                  key={url}
                  describe={false}
                  trigger={
                    <Button variant="ghost" asChild>
                      <Link
                        href={url}
                        aria-label={name}
                        aria-current={pathname.startsWith(url) ? "page" : undefined}
                        onClick={() => setMenu(false)}
                      >
                        <Icon />
                        {!compact && name}
                      </Link>
                    </Button>
                  }
                />
              ))}
            </Navigation>
          </>
        }
        footer={
          <>
            {" "}
            <Link
              href="/profile"
              onClick={() => setMenu(false)}
              aria-label="Профиль"
              className="flex items-center gap-3 p-2 text-sm hover:text-primary"
            >
              <UserRound size={18} />
              {!compact && "Профиль"}
            </Link>
            <ThemeToggle label={!compact} />
          </>
        }
      >
        {error ? (
          <Action className="p-3 text-sm" onClick={refresh}>
            {error} · Повторить
          </Action>
        ) : (
          groups(data ?? []).map(([label, rows]) => (
            <div key={label}>
              <p className="mt-6 mb-2 px-3 text-xs font-semibold text-muted-foreground">{label}</p>
              {rows?.map((row) => (
                <HistoryItem key={row.id} className="recent" current={current === row.id}>
                  <Action
                    className="min-w-0 flex-1 truncate px-3 py-2.5 text-left"
                    title={row.title}
                    aria-label={row.title}
                    disabled={busy}
                    aria-current={current === row.id || undefined}
                    onClick={() => go(row.id)}
                  >
                    {row.title}
                    {titles.get(row.title)! > 1 && (
                      <time dateTime={row.updatedAt} className="block truncate text-xs text-muted-foreground">
                        {new Date(row.updatedAt).toLocaleString("ru-RU")}
                      </time>
                    )}
                  </Action>
                  <HistoryMenu
                    row={row}
                    change={changeHistory}
                    disabled={busy}
                    archived={section === "legacy"}
                  />
                </HistoryItem>
              ))}
            </div>
          ))
        )}
        {hasMore && !error && (
          <Button variant="ghost" disabled={busy || loading} onClick={more}>
            Показать ещё
          </Button>
        )}
      </Sidebar>
    );
  }
  return (
    <>
      {sidebar(false)}
      <DialogSurface
        open={menu}
        placement="custom"
        className="workspace-drawer"
        aria-label="Меню"
        onRequestClose={() => setMenu(false)}
      >
        {sidebar(true)}
      </DialogSurface>
      {history && (
        <HistoryDialog
          space={section}
          current={current ?? ""}
          change={changeHistory}
          close={() => setHistory(false)}
          select={go}
        />
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        {!reader && (
          <Header as="div" className="workspace-mobile-bar justify-between group-data-keyboard/shell:hidden!">
            <Button
              size="icon"
              variant="ghost"
              aria-label="Открыть меню"
              aria-haspopup="dialog"
              aria-expanded={menu}
              onClick={() => setMenu(true)}
            >
              <MenuIcon />
            </Button>
            {mobileTitle ?? (
              <span className="flex items-center gap-2 font-bold">
                <Mark /> Контекст
              </span>
            )}
            <div className="flex">
              {select && (
                <Button
                  size="icon"
                  variant="ghost"
                  disabled={busy}
                  aria-label="Поиск по истории диалогов"
                  onClick={() => search()}
                >
                  <History />
                </Button>
              )}
              <ThemeToggle />
            </div>
          </Header>
        )}
        {!select && !reader && (
          <Header as="div" className="chat-bar max-lg:hidden!">
            <Link href="/chat" className="text-muted-foreground">
              Контекст
            </Link>
            <ChevronRight size={14} className="text-muted-foreground" />
            <strong>{pathname === "/expenses" ? "Расходы" : "Документы"}</strong>
          </Header>
        )}
        <main
          id="main-content"
          tabIndex={-1}
          className={select ? "flex min-h-0 flex-1" : "min-h-0 flex-1 overflow-y-auto"}
        >
          {select || reader ? children : <div className="page-wrap">{children}</div>}
        </main>
      </div>
    </>
  );
}
