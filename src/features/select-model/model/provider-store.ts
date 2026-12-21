"use client";

import { useSyncExternalStore } from "react";

const storageKey = "da-llm-provider";
const eventName = "da-llm-provider";

export function readProviderId() {
  if (typeof window === "undefined") return "auto";
  return window.localStorage.getItem(storageKey) || "assistant-default";
}

function subscribe(onChange: () => void) {
  window.addEventListener(eventName, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(eventName, onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function useProviderId() {
  return useSyncExternalStore(subscribe, readProviderId, () => "assistant-default");
}

export function setProviderId(value: string) {
  window.localStorage.setItem(storageKey, value);
  window.dispatchEvent(new Event(eventName));
}

const scopeKey = "da-doc-scope";
const scopeEvent = "da-doc-scope";

export function readDocumentScope() {
  if (typeof window === "undefined") return "all";
  return window.localStorage.getItem(scopeKey) || "all";
}

function subscribeScope(onChange: () => void) {
  window.addEventListener(scopeEvent, onChange);
  return () => window.removeEventListener(scopeEvent, onChange);
}

export function useDocumentScope() {
  return useSyncExternalStore(subscribeScope, readDocumentScope, () => "all");
}

export function setDocumentScope(value: string) {
  window.localStorage.setItem(scopeKey, value);
  window.dispatchEvent(new Event(scopeEvent));
}
