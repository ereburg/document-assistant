import { useQuery } from "@tanstack/react-query";
import type { resourceKey } from "./resource-key";
export function useResource<T>(
  queryKey: ReturnType<typeof resourceKey>,
  schema: { parse: (input: unknown) => T },
  failure: string,
  pending?: (data: T) => boolean,
) {
  const [, url] = queryKey;
  const result = useQuery<T>({
    queryKey,
    staleTime: 0,
    retry: false,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(30000) });
      if (!response.ok) throw Error(response.status === 404 ? "Документ не найден" : failure);
      return schema.parse(await response.json());
    },
    refetchInterval: (query) => (query.state.data && pending?.(query.state.data) ? 2000 : false),
  });
  return {
    url,
    data: result.data,
    loading: result.isLoading,
    error: result.error
      ? result.error.message === "Документ не найден"
        ? result.error.message
        : failure
      : undefined,
    refresh: () => void result.refetch(),
  };
}
