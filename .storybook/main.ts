import type { StorybookConfig } from "@storybook/nextjs-vite";

import { axeLimit, chunkLimit } from "./budget.mjs";

const config: StorybookConfig = {
  framework: {
    name: "@storybook/nextjs-vite",
    options: { builder: { viteConfigPath: ".storybook/vite.config.ts" } },
  },
  stories: ["./stories/**/*.stories.tsx"],
  addons: ["@storybook/addon-docs", "@storybook/addon-a11y"],
  features: { sidebarOnboardingChecklist: false, menuOnboardingChecklist: false },
  core: { disableProjectJson: true, disableTelemetry: true, disableWhatsNewNotifications: true },
  viteFinal(config, { configType }) {
    if (configType !== "PRODUCTION") return config;
    const build = (config.build ??= {});
    const options = (build.rolldownOptions ??= {});
    // The preview runs in the browser with Vite. Ignore only Next-specific build hints.
    const previous = options.onLog;
    options.onLog = function (level, log, handler) {
      if (
        log.code === "MODULE_LEVEL_DIRECTIVE" &&
        (log.message.includes('"use client"') ||
          (log.message.includes('"use turbopack: no side effects"') &&
            log.id?.endsWith("/next/dist/shared/lib/image-external.js")))
      )
        return;
      if (previous) return previous.call(this, level, log, handler);
      handler(level, log);
    };
    // Rolldown already skips this optional pass on Storybook's cyclic chunk graph.
    options.experimental = {
      ...options.experimental,
      chunkOptimization: { avoidRedundantChunkLoads: false },
    };
    options.output = {
      codeSplitting: {
        groups: [
          {
            name: "preview-runtime",
            test: /node_modules\/storybook\/dist\/preview\/_chunks\//,
            maxSize: 650_000,
            includeDependenciesRecursively: false,
          },
          { name: "next-client", test: /node_modules\/next\/dist\//, includeDependenciesRecursively: false },
        ],
      },
    };
    // axe-core ships as one JS module. Keep the 500 kB ceiling for everything else.
    build.chunkSizeWarningLimit = axeLimit / 1000;
    config.plugins ??= [];
    config.plugins.push({
      name: "context-storybook-size",
      generateBundle(_, bundle) {
        for (const chunk of Object.values(bundle)) {
          if (chunk.type !== "chunk") continue;
          const bytes = Buffer.byteLength(chunk.code);
          if (bytes > chunkLimit(chunk.moduleIds))
            this.error(chunk.fileName + " exceeds Storybook budget: " + bytes + " bytes");
        }
      },
    });
    return config;
  },
};
export default config;
