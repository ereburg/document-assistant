"use client";

import { Moon, Sun } from "lucide-react";
import { useSyncExternalStore } from "react";
import { runWithoutColorTransition } from "@/shared/lib/theme-transition";
import { Button } from "@/shared/ui/button";

const themeEvent = "da-theme";

function currentDark() {
  return document.documentElement.classList.contains("dark");
}

function subscribe(onChange: () => void) {
  window.addEventListener(themeEvent, onChange);
  return () => window.removeEventListener(themeEvent, onChange);
}

export function ThemeToggle() {
  const dark = useSyncExternalStore(subscribe, currentDark, () => false);

  function toggle() {
    const next = !currentDark();
    runWithoutColorTransition(() => {
      document.documentElement.classList.toggle("dark", next);
      localStorage.setItem("theme", next ? "dark" : "light");
      window.dispatchEvent(new Event(themeEvent));
    });
  }

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      onClick={toggle}
      aria-label={dark ? "Светлая тема" : "Тёмная тема"}
    >
      {dark ? <Sun /> : <Moon />}
    </Button>
  );
}
