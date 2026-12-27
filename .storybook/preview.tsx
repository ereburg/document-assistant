import type { Preview } from "@storybook/nextjs-vite";
import { useLayoutEffect } from "react";
import "../src/app/globals.css";
import "../src/app/workspace.css";
import "../src/app/account.css";
import "../src/app/quota.css";
import "./catalog.css";

export default {
  globalTypes: {
    theme: {
      description: "Тема Контекста",
      toolbar: {
        icon: "paintbrush",
        dynamicTitle: true,
        items: [
          { value: "light", title: "Светлая" },
          { value: "dark", title: "Тёмная" },
        ],
      },
    },
  },
  initialGlobals: { theme: "light" },
  parameters: {
    layout: "fullscreen",
    backgrounds: { disable: true },
    nextjs: { appDirectory: true },
    a11y: { test: "error" },
  },
  decorators: [
    function Canvas(Story, context) {
      const dark = context.globals.theme === "dark";
      useLayoutEffect(() => {
        // Base UI renders popups outside the story root.
        document.documentElement.classList.toggle("dark", dark);
        document.documentElement.lang = "ru";
      }, [dark]);
      return (
        <div className="catalog" data-theme={dark ? "dark" : "light"}>
          <div className="catalog-inner">
            <p className="catalog-label">{context.title.split("/").join("  /  ")}</p>
            <h1>{context.name}</h1>
            <Story />
          </div>
        </div>
      );
    },
  ],
} satisfies Preview;
