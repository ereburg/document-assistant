"use client";

import { useQuery } from "@tanstack/react-query";
import type { AuthProvidersDto } from "@/entities/session/model/types";

export const sessionKeys = {
  providers: ["auth", "providers"] as const,
};

export async function fetchAuthProviders(): Promise<AuthProvidersDto> {
  const response = await fetch("/api/auth/providers");
  if (!response.ok) {
    return { emailPassword: false, registration: false, github: false, google: false, demo: true };
  }
  return (await response.json()) as AuthProvidersDto;
}

export function useAuthProvidersQuery() {
  return useQuery({
    queryKey: sessionKeys.providers,
    queryFn: fetchAuthProviders,
    staleTime: 60_000,
  });
}
