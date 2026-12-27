"use client";

import { useSyncExternalStore } from "react";

const storageKey = "da-llm-provider";

export function readProviderId() {
  if (typeof window === "undefined") return "auto";
  return window.localStorage.getItem(storageKey) || "auto";
}

function subscribe(onChange: () => void) {
  window.addEventListener(storageKey, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(storageKey, onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function useProviderId() {
  return useSyncExternalStore(subscribe, readProviderId, () => "auto");
}

export function setProviderId(value: string) {
  window.localStorage.setItem(storageKey, value);
  window.dispatchEvent(new Event(storageKey));
}
