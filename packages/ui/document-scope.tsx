"use client";

import { ChevronDown, Folders } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "./button";

export function DocumentScopeButton({
  label,
  children,
  open,
  onClick,
  disabled,
}: {
  label: string;
  children?: ReactNode;
  open: boolean;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <Button
      size="sm"
      type="button"
      variant="ghost"
      disabled={disabled}
      data-document-scope=""
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-label={label + " · Выбрать документы"}
      onClick={onClick}
    >
      <Folders aria-hidden />
      {children ?? <span>{label}</span>}
      <ChevronDown aria-hidden />
    </Button>
  );
}
