import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";
import boundaries from "eslint-plugin-boundaries";

const sliceLayers = ["views", "widgets", "features", "entities"];

const config = [
  { ignores: [".next/**", "node_modules/**", "drizzle/**", "next-env.d.ts", "coverage/**", "playwright-report/**", "test-results/**"] },
  ...nextCoreWebVitals,
  ...nextTypescript,
  {
    files: ["src/**/*.{ts,tsx}"],
    plugins: { boundaries },
    settings: {
      "boundaries/elements": [
        { type: "next-app", pattern: "src/app/**" },
        { type: "proxy", pattern: "src/proxy.ts" },
        { type: "app-layer", pattern: "src/_app/**" },
        { type: "views", pattern: "src/views/*", capture: ["slice"] },
        { type: "widgets", pattern: "src/widgets/*", capture: ["slice"] },
        { type: "features", pattern: "src/features/*", capture: ["slice"] },
        { type: "entities", pattern: "src/entities/*", capture: ["slice"] },
        { type: "shared", pattern: "src/shared/**" },
        { type: "server", pattern: "src/server/**" },
      ],
    },
    rules: {
      "boundaries/dependencies": [
        "error",
        {
          default: "disallow",
          policies: [
            { from: { element: { type: "next-app" } }, allow: { to: { element: { types: ["app-layer", "views", "shared"] } } } },
            { from: { element: { type: "proxy" } }, allow: { to: { element: { type: "server" } } } },
            { from: { element: { type: "app-layer" } }, allow: { to: { element: { types: ["views", "widgets", "features", "entities", "shared", "server"] } } } },
            { from: { element: { type: "views" } }, allow: { to: { element: { types: ["widgets", "features", "entities", "shared"] } } } },
            { from: { element: { type: "widgets" } }, allow: { to: { element: { types: ["features", "entities", "shared"] } } } },
            { from: { element: { type: "features" } }, allow: { to: { element: { types: ["entities", "shared"] } } } },
            { from: { element: { type: "entities" } }, allow: { to: { element: { type: "shared" } } } },
            ...sliceLayers.map((layer) => ({
              from: { element: { type: layer } },
              allow: { to: { element: { type: layer, captured: { slice: "{{ from.element.captured.slice }}" } } } },
            })),
            { from: { element: { type: "entities" } }, allow: { to: { element: { type: "entities" }, file: { path: "**/@x/*.ts" } } } },
            { from: { element: { type: "shared" } }, allow: { to: { element: { type: "shared" } } } },
            { from: { element: { type: "server" } }, allow: { to: { element: { type: "server" } } } },
            { from: { element: { type: "server" } }, allow: { to: { element: { type: "entities" }, dependency: { kind: "type" } } } },
            { from: { element: { type: "server" } }, allow: { to: { element: { type: "entities" }, file: { path: "**/model/**" } } } },
          ],
        },
      ],
    },
  },
  {
    files: ["src/{views,widgets,features,entities,shared}/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@/server", "@/server/*"],
              message: "Клиентские слайсы не импортируют сервер. Данные приходят через /api.",
            },
          ],
        },
      ],
    },
  },
];

export default config;
