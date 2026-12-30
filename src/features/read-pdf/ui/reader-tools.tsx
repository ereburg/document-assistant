import { Toolbar } from "@/shared/ui/workspace";
import { Tooltip } from "@/shared/ui/feedback";
import { Action, Button } from "@/shared/ui/button";
import { NextPageIcon, PreviousPageIcon, ZoomInIcon, ZoomOutIcon } from "@/shared/ui/icons";
import type { ReactNode } from "react";

type Props = {
  surface: "source" | "document";
  position: number;
  count?: number;
  numbered: boolean;
  original?: boolean;
  zoom: number;
  onZoom: (value: number) => void;
  onGo: (page: number) => void;
  onJump?: () => void;
  children?: ReactNode;
};

export function ReaderTools({
  surface,
  position,
  count,
  numbered,
  original,
  zoom,
  onZoom,
  onGo,
  onJump,
  children,
}: Props) {
  const source = surface === "source";
  const jump = original && onJump;
  return (
    <Toolbar className="reader-tools" label="Навигация и масштаб">
      <Button
        size="icon-sm"
        variant="ghost"
        aria-label={source && !original ? "Назад по документу" : "Предыдущая страница"}
        disabled={!count || position <= 1}
        onClick={() => onGo(position - 1)}
      >
        <PreviousPageIcon />
      </Button>
      {jump && (
        <Tooltip
          text="Перейти на страницу"
          trigger={
            <Action
              className="page-jump"
              onClick={jump}
              aria-label={`Выбрать страницу, сейчас ${position} / ${count}`}
            >
              {position} / {count}
            </Action>
          }
        />
      )}
      <span className={jump ? "sr-only" : undefined} aria-live="polite">
        {numbered ? "стр." : source ? "Фрагмент" : "№"} {position}
        {count ? " из " + count : ""}
      </span>
      <Button
        size="icon-sm"
        variant="ghost"
        aria-label={source && !original ? "Вперёд по документу" : "Следующая страница"}
        disabled={!count || position >= count}
        onClick={() => onGo(position + 1)}
      >
        <NextPageIcon />
      </Button>
      {source && <span className="mx-1 h-4 border-l border-border" />}
      <Button
        size="icon-sm"
        variant="ghost"
        aria-label={original ? "Уменьшить масштаб" : "Уменьшить текст"}
        disabled={zoom <= 80}
        onClick={() => onZoom(zoom - 10)}
      >
        <ZoomOutIcon />
      </Button>
      <Action aria-label={`Сбросить масштаб, сейчас ${zoom}%`} onClick={() => onZoom(100)}>
        {zoom}%
      </Action>
      <Button
        size="icon-sm"
        variant="ghost"
        aria-label={original ? "Увеличить масштаб" : "Увеличить текст"}
        disabled={zoom >= (original ? 300 : 180)}
        onClick={() => onZoom(zoom + 10)}
      >
        <ZoomInIcon />
      </Button>
      {children}
    </Toolbar>
  );
}
