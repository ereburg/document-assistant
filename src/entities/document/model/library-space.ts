"use client";
import { useSyncExternalStore } from "react";

export type LibrarySpace = "personal" | "examples";
const key = "da-library-space";
const event = "da-library-change";

export function readLibrarySpace() {
  const value = sessionStorage.getItem(key);
  return value === "examples" || value === "personal" ? value : undefined;
}

export function rememberLibrarySpace(space: LibrarySpace) {
  if (readLibrarySpace() === space) return;
  sessionStorage.setItem(key, space);
  window.dispatchEvent(new Event(event));
}

function subscribe(notify: () => void) {
  window.addEventListener(event, notify);
  return () => window.removeEventListener(event, notify);
}
export function useLibrarySpace() {
  return useSyncExternalStore(subscribe, readLibrarySpace, () => undefined) ?? "personal";
}
