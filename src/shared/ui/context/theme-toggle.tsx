"use client";

import { DarkThemeIcon, LightThemeIcon } from "@/shared/ui/icons";
import { useSyncExternalStore } from "react";
import { Button } from "@/shared/ui/button";

const themeEvent = "da-theme";

function currentDark() {
  return document.documentElement.classList.contains("dark");
}

function subscribe(onChange: () => void) {
  window.addEventListener(themeEvent, onChange);
  return () => window.removeEventListener(themeEvent, onChange);
}

export function ThemeToggle({ label = false }: { label?: boolean } = {}) {
  const dark = useSyncExternalStore(subscribe, currentDark, () => false);

  function toggle() {
    const next = !currentDark();
    const sheet = document.createElement("style");
    sheet.textContent = "*,*::before,*::after{transition:none!important}";
    document.head.append(sheet);
    document.documentElement.classList.toggle("dark", next);
    void window.getComputedStyle(document.body).color;
    requestAnimationFrame(() => sheet.remove());
    localStorage.setItem("theme", next ? "dark" : "light");
    window.dispatchEvent(new Event(themeEvent));
  }

  return (
    <Button
      type="button"
      variant="ghost"
      size={label ? "default" : "icon"}
      onClick={toggle}
      aria-label={dark ? "Светлая тема" : "Тёмная тема"}
    >
      {dark ? <LightThemeIcon /> : <DarkThemeIcon />}
      {label && (dark ? "Светлая тема" : "Тёмная тема")}
    </Button>
  );
}
