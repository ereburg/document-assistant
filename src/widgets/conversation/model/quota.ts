import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import type { z } from "zod";
import { providersResponse } from "@/entities/llm-provider";
export type Profiles = z.infer<typeof providersResponse>;
export type Quota = NonNullable<Profiles["quota"]>;
export type Limit = "personal" | "daily" | "minute" | "pending" | "offline";
export function isCloud(profile: string) {
  return profile === "auto" || profile.startsWith("assistant-");
}
export function quotaLimit(quota?: Quota): Limit | undefined {
  if (!quota || quota.platform === "unconfigured") return;
  if (!quota.remaining) return quota.pending ? "pending" : "personal";
  if (quota.platform === "daily_limit") return "daily";
  if (quota.platform === "minute_limit") return "minute";
}
export function countdown(reset: string, now: number) {
  const minutes = Math.max(0, Math.ceil((Date.parse(reset) - now) / 60000));
  return minutes >= 60 ? Math.floor(minutes / 60) + " ч " + (minutes % 60) + " мин" : minutes + " мин";
}
const event = "context-quota-refresh";
export function refreshQuota() {
  window.dispatchEvent(new Event(event));
  // Tabs share only a refresh signal. Each tab reads its own authenticated response.
  try {
    localStorage.setItem(event, crypto.randomUUID());
  } catch {
    /* storage disabled */
  }
}
export function useProfiles() {
  const { data, refetch, dataUpdatedAt } = useQuery({
    queryKey: ["chat-profiles"],
    gcTime: 0,
    staleTime: 0,
    refetchOnWindowFocus: true,
    queryFn: async ({ signal }) => {
      const response = await fetch("/api/providers", { signal, cache: "no-store" });
      if (!response.ok) throw Error("Не удалось получить режимы");
      return providersResponse.parse(await response.json());
    },
  });
  useEffect(() => {
    const sync = () => {
      void refetch();
    };
    const storage = (e: StorageEvent) => {
      if (e.key === event) sync();
    };
    window.addEventListener(event, sync);
    window.addEventListener("storage", storage);
    const q = data?.quota;
    const wait = q?.pending
      ? 4000
      : q?.platform === "minute_limit"
        ? 60000 - (Date.now() % 60000) + 250
        : q
          ? Math.max(5000, Date.parse(q.resetsAt) - Date.now() + 250)
          : 0;
    const timer = wait ? setTimeout(sync, wait) : undefined;
    return () => {
      clearTimeout(timer);
      window.removeEventListener(event, sync);
      window.removeEventListener("storage", storage);
    };
  }, [refetch, data, dataUpdatedAt]);
  return data;
}
