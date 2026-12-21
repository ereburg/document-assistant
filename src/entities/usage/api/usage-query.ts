"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { UsageSummary } from "@/entities/usage/model/types";
import { readApiError } from "@/shared/api/errors";

export const usageKeys = {
  all: ["usage"] as const,
  summary: (days: number) => [...usageKeys.all, "summary", days] as const,
};

export async function fetchUsage(days: number) {
  const response = await fetch(`/api/usage?days=${days}`);
  if (!response.ok) throw new Error(await readApiError(response, "Не удалось загрузить расходы"));
  return (await response.json()) as UsageSummary;
}

export function useUsageQuery(days: number) {
  return useQuery({
    queryKey: usageKeys.summary(days),
    queryFn: () => fetchUsage(days),
    placeholderData: keepPreviousData,
  });
}
