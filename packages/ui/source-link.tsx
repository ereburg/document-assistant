"use client";

import { SourceLink } from "@kotsarstvo/ui/source-link";
import "@kotsarstvo/ui/source-link.css";
import { FileText } from "lucide-react";
import type { ReactNode } from "react";

type Props = {
  title: string;
  index: number;
  page?: number | null;
  pages?: number;
  heading?: string | null;
  excerpt?: string;
  thumbnail?: ReactNode;
  compact?: boolean;
  pressed?: boolean;
  className: string;
  onOpen: (trigger: HTMLButtonElement) => void;
};

// Navigation stays in the caller. A page, heading or quote alone cannot identify a passage.
export function DocumentSourceLink({
  title,
  index,
  page,
  pages,
  heading,
  excerpt,
  thumbnail,
  compact,
  pressed,
  className,
  onOpen,
}: Props) {
  const pageLabel = page
    ? compact
      ? "стр. " + page
      : "Страница " + page + (pages ? " из " + pages : "")
    : "";
  const position = [pageLabel, heading].filter(Boolean).join(" · ");
  const action = "Сверить с оригиналом";
  return (
    <SourceLink
      className={className}
      variant={compact ? "compact" : "card"}
      index={index}
      title={title}
      media={thumbnail ?? <FileText size={compact ? 16 : 22} />}
      position={position}
      excerpt={excerpt}
      action={action}
      aria-pressed={pressed}
      onOpen={onOpen}
    />
  );
}
