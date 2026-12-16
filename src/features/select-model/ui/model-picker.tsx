"use client";

import { useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";
import type { ProviderOption } from "@/entities/llm-provider/model/types";
import { Button } from "@/shared/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/shared/ui/dropdown-menu";
import { setProviderId, useProviderId } from "../model/provider-store";

const autoOption: ProviderOption = {
  id: "auto",
  label: "Авто",
  configured: true,
  supportsTools: true,
  supportsUsage: true,
};

export function ModelPicker({ compact = false }: { compact?: boolean }) {
  const selected = useProviderId();
  const [options, setOptions] = useState<ProviderOption[]>([autoOption]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/providers", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { providers?: ProviderOption[] } | null) => {
        if (!cancelled && body?.providers) setOptions([autoOption, ...body.providers]);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const current = options.find((option) => option.id === selected) ?? autoOption;
  const demo = current.id === "demo" || (current.id === "auto" && options.every((option) => option.id === "auto" || option.id === "demo" || !option.configured));

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="ghost" size={compact ? "sm" : "sm"} className="h-8 gap-1 px-2 font-normal text-muted-foreground" aria-label="Модель">
          <span>Модель</span>
          <span className="text-foreground">{current.label}</span>
          {demo ? <span className="rounded-md bg-brand-soft px-1.5 py-0.5 text-[11px] text-brand-soft-foreground">демо</span> : null}
          <ChevronDown className="size-3.5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel>Модель ответа</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={selected} onValueChange={setProviderId}>
          {options.map((option) => (
            <DropdownMenuRadioItem key={option.id} value={option.id} disabled={!option.configured}>
              <span className="flex min-w-0 flex-col">
                <span>{option.label}</span>
                {option.id === "demo" ? <span className="text-xs text-muted-foreground">Ответ из найденных фрагментов, без ключа</span> : null}
                {!option.configured ? <span className="text-xs text-muted-foreground">Не настроен</span> : null}
              </span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
