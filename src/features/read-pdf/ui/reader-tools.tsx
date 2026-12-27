import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight, Minus, Plus } from "lucide-react";
import { Button } from "@/shared/ui/button";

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
    <div className="reader-tools" role="group" aria-label="Навигация и масштаб">
      <Button
        size="icon-sm"
        variant="ghost"
        aria-label={source ? "Назад по документу" : "Предыдущая страница"}
        disabled={!count || position <= 1}
        onClick={() => onGo(position - 1)}
      >
        <ChevronLeft />
      </Button>
      {jump && (
        <button
          className="page-jump"
          title="Перейти на страницу"
          onClick={jump}
          aria-label={`Выбрать страницу, сейчас ${position} / ${count}`}
        >
          {position} / {count}
        </button>
      )}
      <span className={jump ? "sr-only" : undefined} aria-live="polite">
        {numbered ? "стр." : source ? "Фрагмент" : "№"} {position}
        {count ? " из " + count : ""}
      </span>
      <Button
        size="icon-sm"
        variant="ghost"
        aria-label={source ? "Вперёд по документу" : "Следующая страница"}
        disabled={!count || position >= count}
        onClick={() => onGo(position + 1)}
      >
        <ChevronRight />
      </Button>
      {source && <span className="mx-1 h-4 border-l border-border" />}
      <Button
        size="icon-sm"
        variant="ghost"
        aria-label={original ? "Уменьшить масштаб" : "Уменьшить текст"}
        disabled={zoom <= 80}
        onClick={() => onZoom(zoom - 10)}
      >
        <Minus />
      </Button>
      <button aria-label={`Сбросить масштаб, сейчас ${zoom}%`} onClick={() => onZoom(100)}>
        {zoom}%
      </button>
      <Button
        size="icon-sm"
        variant="ghost"
        aria-label={original ? "Увеличить масштаб" : "Увеличить текст"}
        disabled={zoom >= (original ? 300 : 180)}
        onClick={() => onZoom(zoom + 10)}
      >
        <Plus />
      </Button>
      {children}
    </div>
  );
}
