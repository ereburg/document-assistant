import { useEffect, useState, useSyncExternalStore } from "react";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/ui/context/select";
import type { z } from "zod";
import { providersResponse } from "@/entities/chat-message/model/contracts";

type ProviderOption = z.infer<typeof providersResponse>["providers"][number];

const providerEvent = "da-llm-provider";

export function readProvider() {
  return window.localStorage.getItem("da-llm-provider") || "auto";
}

function subscribeProvider(onChange: () => void) {
  window.addEventListener(providerEvent, onChange);
  return () => window.removeEventListener(providerEvent, onChange);
}

function storeProvider(value: string) {
  window.localStorage.setItem("da-llm-provider", value);
  window.dispatchEvent(new Event(providerEvent));
}

export function ProviderPicker() {
  const provider = useSyncExternalStore(subscribeProvider, readProvider, () => "auto");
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
      <Select value={provider} onValueChange={storeProvider}>
        <SelectTrigger aria-label="Провайдер" className="max-w-24 min-w-0 border-0 shadow-none sm:max-w-36">
          <SelectValue placeholder="Авто" />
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
