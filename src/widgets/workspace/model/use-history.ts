import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { chatList } from "@/entities/chat-message/model/contracts";

const historyKey = ["context", "/api/chats"] as const;

export function useHistory(search = "") {
  const client = useQueryClient();
  const refresh = useCallback(() => void client.invalidateQueries({ queryKey: historyKey }), [client]);
  const query = useInfiniteQuery({
    queryKey: [...historyKey, search],
    initialPageParam: null as string | null,
    staleTime: 15000,
    retry: false,
    queryFn: async (context) => {
      const pageParam = context.pageParam;
      // Preserve the shared first-page request across short remounts.
      // Reading context.signal opts into cancellation on the last unsubscribe.
      const timeout = AbortSignal.timeout(30000);
      const params = new URLSearchParams();
      if (search) params.set("q", search);
      if (pageParam) params.set("cursor", pageParam);
      const response = await fetch("/api/chats" + (params.size ? "?" + params : ""), {
        signal: search || pageParam ? AbortSignal.any([context.signal, timeout]) : timeout,
        cache: "no-store",
      });
      if (!response.ok) throw Error("История недоступна");
      const data: unknown = await response.json();
      return {
        rows: chatList.parse(data),
        next:
          data && typeof data === "object" && "nextCursor" in data && typeof data.nextCursor === "string"
            ? data.nextCursor
            : null,
      };
    },
    getNextPageParam: (page) => page.next,
  });
  return {
    rows: query.data?.pages.flatMap((page) => page.rows),
    error: query.error?.message,
    refresh,
    hasMore: query.hasNextPage,
    loading: query.isFetching,
    more: () => void query.fetchNextPage(),
  };
}
