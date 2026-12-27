"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  UserRound,
  ChevronRight,
  History,
  ChartNoAxesColumn,
  Ellipsis,
  Files,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  SquarePen,
  X,
} from "lucide-react";
import type { ChatSummary } from "@/entities/chat";
import { Mark } from "@/shared/ui/context/brand";
import { Button } from "@/shared/ui/context/button";
import { ThemeToggle } from "@/shared/ui/context/theme-toggle";
import { rememberConversation } from "@/widgets/workspace/ui/conversation";
import { HistoryDialog } from "@/widgets/workspace/ui/history";
import { useHistory } from "../model/use-history";

type Props = {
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

export function Workspace({ reading, mobileTitle, current, busy, select, renamed, children }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const reader = pathname.startsWith("/documents/");
  const [rail, setRail] = useState(false);
  const [history, setHistory] = useState<string | null>(null);
  const menu = useRef<HTMLDialogElement>(null);
  const { rows: data, error, refresh, hasMore, loading, more } = useHistory();
  const wasBusy = useRef(busy);
  useEffect(() => {
    if (wasBusy.current && !busy) refresh();
    wasBusy.current = busy;
  }, [busy, refresh]);

  useEffect(() => {
    const media = matchMedia("(min-width: 64rem)");
    function resize() {
      if (media.matches) menu.current?.close();
      setRail(localStorage.getItem("context-rail") === "1");
    }
    resize();
    media.addEventListener("change", resize);
    return () => media.removeEventListener("change", resize);
  }, []);

  function go(id: string | null) {
    menu.current?.close();
    setHistory(null);
    if (select) select(id);
    else {
      rememberConversation(id);
      router.push("/chat");
    }
  }

  function search(query = "") {
    menu.current?.close();
    setHistory(query);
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
      <>
        <div className="brand-row">
          <Link
            href="/chat"
            aria-label="Чат"
            className="flex items-center gap-2"
            onClick={() => menu.current?.close()}
          >
            <Mark />
            {!compact && "Контекст"}
          </Link>
          <Button
            size="icon"
            variant="ghost"
            title={toggleLabel}
            aria-label={toggleLabel}
            aria-expanded={!compact}
            onClick={() => {
              if (mobile) return menu.current?.close();
              if (reading) return menu.current?.showModal();
              localStorage.setItem("context-rail", rail ? "0" : "1");
              setRail(!rail);
            }}
          >
            {mobile ? <X /> : compact ? <PanelLeftOpen /> : <PanelLeftClose />}
          </Button>
        </div>
        <nav aria-label="Основная навигация" className="flex flex-col gap-1">
          <Button
            variant="secondary"
            disabled={busy}
            aria-label="Новый чат"
            title="Новый диалог"
            onClick={() => go(null)}
          >
            <SquarePen />
            {!compact && (
              <>
                Новый диалог<kbd>⌘ N</kbd>
              </>
            )}
          </Button>
          <Button
            variant="ghost"
            title="Поиск по истории и файлам"
            aria-label="История диалогов"
            disabled={busy}
            onClick={() => search()}
          >
            <Search />
            {!compact && (
              <>
                Поиск<kbd>⌘ K</kbd>
              </>
            )}
          </Button>
          {(
            [
              ["/documents", "Документы", Files],
              ["/expenses", "Расходы", ChartNoAxesColumn],
            ] as const
          ).map(([url, name, Icon]) => (
            <Button key={url} variant="ghost" asChild>
              <Link
                href={url}
                aria-label={name}
                title={name}
                aria-current={pathname.startsWith(url) ? "page" : undefined}
                onClick={() => menu.current?.close()}
              >
                <Icon />
                {!compact && name}
              </Link>
            </Button>
          ))}
        </nav>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {!compact &&
            (error ? (
              <button className="p-3 text-sm" onClick={refresh}>
                {error} · Повторить
              </button>
            ) : (
              groups(data ?? []).map(([label, rows]) => (
                <div key={label}>
                  <p className="mt-6 mb-2 px-3 text-xs font-semibold text-muted-foreground">{label}</p>
                  {rows?.map((row) => (
                    <div key={row.id} className="recent" data-active={current === row.id}>
                      <button
                        className="min-w-0 flex-1 truncate px-3 py-2.5 text-left"
                        title={row.title}
                        disabled={busy}
                        aria-current={current === row.id || undefined}
                        onClick={() => go(row.id)}
                      >
                        {row.title}
                      </button>
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        disabled={busy}
                        aria-label={`Действия с диалогом «${row.title}»`}
                        onClick={() => search(row.title)}
                      >
                        <Ellipsis />
                      </Button>
                    </div>
                  ))}
                </div>
              ))
            ))}
          {!compact && hasMore && !error && (
            <Button variant="ghost" disabled={busy || loading} onClick={more}>
              Показать ещё
            </Button>
          )}
        </div>
        <div className="border-t border-border py-3">
          <Link
            href="/profile"
            aria-label="Профиль"
            className="flex items-center gap-3 p-2 text-sm hover:text-primary"
          >
            <UserRound size={18} />
            {!compact && "Профиль"}
          </Link>
          <ThemeToggle label={!compact} />
        </div>
      </>
    );
  }

  return (
    <>
      <aside data-sidebar="sidebar" className="workspace-side hidden lg:flex" data-rail={rail || !!reading}>
        {sidebar(false)}
      </aside>
      <dialog
        className="workspace-drawer"
        ref={menu}
        aria-label="Меню"
        onClick={(e) => {
          if (e.target === e.currentTarget) menu.current?.close();
        }}
      >
        <div className="workspace-side">{sidebar(true)}</div>
      </dialog>
      {history != null && (
        <HistoryDialog
          current={current ?? ""}
          renamed={renamed ?? (() => {})}
          initial={history}
          close={() => setHistory(null)}
          select={go}
        />
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        {!reader && (
          <div className="flex shrink-0 items-center justify-between border-b border-border px-3 py-2 lg:hidden group-data-keyboard/shell:hidden">
            <Button
              size="icon"
              variant="ghost"
              aria-label="Открыть меню"
              onClick={() => menu.current?.showModal()}
            >
              <Menu />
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
                  aria-label="История диалогов"
                  onClick={() => search()}
                >
                  <History />
                </Button>
              )}
              <ThemeToggle />
            </div>
          </div>
        )}
        {!select && !reader && (
          <div className="chat-bar max-lg:hidden!">
            <Link href="/chat" className="text-muted-foreground">
              Контекст
            </Link>
            <ChevronRight size={14} className="text-muted-foreground" />
            <strong>{pathname === "/expenses" ? "Расходы" : "Документы"}</strong>
          </div>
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
