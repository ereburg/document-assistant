import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

// Server-rendered controls must wait for React to attach their event handlers.
export function useHydrated() {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}
