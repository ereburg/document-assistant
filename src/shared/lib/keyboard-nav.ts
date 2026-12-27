"use client";

import { useSyncExternalStore } from "react";

let keyboard = false;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function installKeyboardNav() {
  function onKey(event: KeyboardEvent) {
    if (event.key !== "Tab") return;
    keyboard = true;
    document.documentElement.dataset.keyboardNav = "true";
    emit();
  }
  function onPointer() {
    if (!keyboard) return;
    keyboard = false;
    delete document.documentElement.dataset.keyboardNav;
    emit();
  }
  window.addEventListener("keydown", onKey, true);
  window.addEventListener("pointerdown", onPointer, true);
  return () => {
    window.removeEventListener("keydown", onKey, true);
    window.removeEventListener("pointerdown", onPointer, true);
  };
}

export function useKeyboardNav() {
  return useSyncExternalStore(
    subscribe,
    () => keyboard,
    () => false,
  );
}
