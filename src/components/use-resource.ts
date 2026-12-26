import { useEffect, useRef, useState } from "react";

type State<T> = { url: string; data?: T; error?: string; loading: boolean };

export function useResource<T>(
  url: string,
  schema: { parse: (input: unknown) => T },
  failure: string,
  pending?: (data: T) => boolean,
) {
  const [state, setState] = useState<State<T>>({ url, loading: true });
  const reload = useRef<() => void>(() => {});

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let active: AbortController | undefined;
    async function read() {
      clearTimeout(timer);
      active?.abort();
      const controller = new AbortController();
      active = controller;
      const { signal } = controller;
      setState((prev) => ({ url, data: prev.url === url ? prev.data : undefined, loading: true }));
      try {
        const response = await fetch(url, { cache: "no-store", signal });
        if (response.status === 404) {
          if (!signal.aborted) setState({ url, error: "Документ не найден", loading: false });
          return;
        }
        if (!response.ok) throw new Error();
        const data = schema.parse(await response.json());
        if (signal.aborted) return;
        setState({ url, data, loading: false });
        if (!document.hidden && pending?.(data)) timer = setTimeout(read, 2000);
      } catch {
        if (!signal.aborted) setState((prev) => ({ ...prev, error: failure, loading: false }));
      }
    }
    function visibility() {
      clearTimeout(timer);
      if (!document.hidden) void read();
    }
    reload.current = read;
    void read();
    document.addEventListener("visibilitychange", visibility);
    return () => {
      active?.abort();
      clearTimeout(timer);
      reload.current = () => {};
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [url, schema, failure, pending]);

  return {
    ...(state.url === url ? state : { url, loading: true, data: undefined, error: undefined }),
    refresh: () => reload.current(),
  };
}
