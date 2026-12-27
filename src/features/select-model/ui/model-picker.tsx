"use client";

import { useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";
import type { ProviderOption } from "@/entities/llm-provider/model/types";
import { Button } from "@/shared/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/shared/ui/dropdown-menu";
import { setProviderId, useProviderId } from "../model/provider-store";

const fallbackOption: ProviderOption = {
  id: "demo",
  label: "Демо",
  configured: true,
  supportsTools: true,
  supportsUsage: true,
  isFree: true,
};

export function ModelPicker({ compact = false }: { compact?: boolean }) {
  const selected = useProviderId();
  const [options, setOptions] = useState<ProviderOption[]>([fallbackOption]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/providers", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { providers?: ProviderOption[] } | null) => {
        if (!cancelled && body?.providers?.length) setOptions(body.providers);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const current =
    options.find((option) => option.id === selected) ??
    options.find((option) => option.configured) ??
    fallbackOption;
  const demo = current.id === "demo" || current.isFree;

  useEffect(() => {
    const option = options.find((item) => item.id === selected);
    if (!option) {
      const next = options.find((item) => item.configured);
      if (next) setProviderId(next.id);
      return;
    }
    if (!option.configured) {
      const next = options.find((item) => item.configured);
      if (next) setProviderId(next.id);
    }
  }, [options, selected]);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size={compact ? "sm" : "sm"}
            className="h-8 max-w-[46vw] min-w-0 gap-1 px-2 font-normal text-muted-foreground"
            aria-label="Модель"
          >
            <span className="hidden sm:inline">Модель</span>
            <span className="truncate text-foreground">{current.label}</span>
            {demo ? (
              <span className="hidden rounded-md bg-brand-soft px-1.5 py-0.5 text-[11px] text-brand-soft-foreground sm:inline">
                демо
              </span>
            ) : null}
            <ChevronDown className="size-3.5" />
          </Button>
        }
      />
      <DropdownMenuContent align="end" className="w-72">
        <DropdownMenuLabel>Модель ответа</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={current.configured ? selected : current.id}
          onValueChange={setProviderId}
        >
          {options.map((option) => (
            <DropdownMenuRadioItem key={option.id} value={option.id} disabled={!option.configured}>
              <span className="flex min-w-0 flex-col">
                <span>{option.label}</span>
                {option.id === "demo" ? (
                  <span className="text-xs text-muted-foreground">
                    Ответ из найденных фрагментов, без ключа
                  </span>
                ) : null}
                {!option.configured && option.hint ? (
                  <span className="text-xs text-muted-foreground">{option.hint}</span>
                ) : null}
              </span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
