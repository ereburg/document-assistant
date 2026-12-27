import { useEffect, useState } from "react";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/ui/context/select";
import { setProviderId, useProviderId } from "@/features/select-model";
import type { z } from "zod";
import { providersResponse } from "@/entities/chat-message/model/contracts";

type ProviderOption = z.infer<typeof providersResponse>["providers"][number];

export function ProviderPicker() {
  const provider = useProviderId();
  const [providers, setProviders] = useState<ProviderOption[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/providers", { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { providers?: ProviderOption[] } | null) => {
        if (body) setProviders(providersResponse.parse(body).providers);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  return (
    <div className="flex items-center gap-3">
      <Select
        value={provider}
        items={{ auto: "Авто", ...Object.fromEntries(providers.map((p) => [p.id, p.label])) }}
        onValueChange={(value) => {
          if (value) setProviderId(value);
        }}
      >
        <SelectTrigger aria-label="Провайдер" className="max-w-24 min-w-0 border-0 shadow-none sm:max-w-36">
          <SelectValue data-slot="select-value" placeholder="Авто" />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            <SelectItem value="auto">Авто</SelectItem>
            {providers.map((item) => (
              <SelectItem key={item.id} value={item.id} disabled={!item.configured}>
                {item.label}
                {item.configured ? "" : " (нет ключа)"}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </div>
  );
}
