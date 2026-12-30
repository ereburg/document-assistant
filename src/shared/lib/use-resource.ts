import { useQuery } from "@tanstack/react-query";
import type { resourceKey } from "./resource-key";
class ResourceUnavailable extends Error {}

export function useResource<T>(
  queryKey: ReturnType<typeof resourceKey>,
  schema: { parse: (input: unknown) => T },
  failure: string,
  pending?: (data: T) => boolean,
  enabled = true,
) {
  const [, url] = queryKey;
  const result = useQuery<T>({
    queryKey,
    enabled,
    staleTime: 0,
    retry: false,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(30000) });
      if ([401, 403, 404, 410].includes(response.status)) throw new ResourceUnavailable("Документ не найден");
      if (!response.ok) throw Error(failure);
      return schema.parse(await response.json());
    },
    refetchInterval: (query) => (query.state.data && pending?.(query.state.data) ? 2000 : false),
  });
  return {
    url,
    data: result.error instanceof ResourceUnavailable ? undefined : result.data,
    unavailable: result.error instanceof ResourceUnavailable,
    checked: result.isFetchedAfterMount,
    loading: result.isLoading,
    error: result.error
      ? result.error instanceof ResourceUnavailable
        ? result.error.message
        : failure
      : undefined,
    refresh: () => void result.refetch(),
  };
}
