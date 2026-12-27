"use client";

import { Plus, SquarePen } from "lucide-react";
import { Button } from "@/shared/ui/button";

export function NewChatButton({
  onClick,
  variant = "sidebar",
}: {
  onClick: () => void;
  variant?: "sidebar" | "header";
}) {
  if (variant === "header") {
    return (
      <Button type="button" variant="ghost" size="icon" onClick={onClick} aria-label="Новый чат">
        <Plus />
      </Button>
    );
  }
  return (
    <Button
      type="button"
      variant="outline"
      className="h-9 w-full justify-start bg-background shadow-none"
      onClick={onClick}
    >
      <SquarePen data-icon="inline-start" />
      Новый чат
      <span className="ml-auto hidden font-sans text-[11px] tracking-wide text-muted-foreground sm:inline">
        Ctrl K
      </span>
    </Button>
  );
}
