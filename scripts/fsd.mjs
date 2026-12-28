import { readFileSync } from "node:fs";
import path from "node:path";

const allowed = {
  app: ["_app", "views", "shared"],
  "proxy.ts": ["server"],
  "instrumentation.ts": ["server"],
  _app: ["views", "widgets", "features", "entities", "shared", "server"],
  views: ["widgets", "features", "entities", "shared"],
  widgets: ["features", "entities", "shared"],
  features: ["entities", "shared"],
  entities: ["shared"],
  shared: [],
  server: [],
};
const sliced = new Set(["views", "widgets", "features", "entities"]);

export function canImport(from, to, typeOnly) {
  const [layer, slice] = from.split("/");
  const [target, other, ...rest] = to.split("/");
  if (!Object.hasOwn(allowed, layer)) return false;
  if (layer === target) {
    if (!sliced.has(layer) || slice === other) return true;
    return layer === "entities" && rest.join("/") === "@x/" + slice;
  }
  if (target === "entities") {
    if (!other || rest.length) return false;
    if (layer === "server") return typeOnly || other === "chat-message";
  }
  return allowed[layer].includes(target);
}

// Shared code can only depend on its own files and declared runtime packages.
export function allowedWorkspaceImport(file, spec, dependencies) {
  if (!spec || typeof spec !== "string") return false;
  if (spec.startsWith(".")) {
    const target = path.posix.normalize(path.posix.join(path.posix.dirname(file), spec));
    return !target.startsWith("../") && target !== ".." && !target.split("/").includes("node_modules");
  }
  const name = spec
    .split("/")
    .slice(0, spec.startsWith("@") ? 2 : 1)
    .join("/");
  return dependencies.has(name) && !["next", "server-only", "@context/browser"].includes(name);
}

export default {
  meta: { name: "fsd" },
  rules: {
    workspace: {
      meta: { type: "problem", schema: [] },
      create(context) {
        const [area, name, ...parts] = path.relative(context.cwd, context.filename).split(path.sep);
        if (area !== "packages" && area !== "apps") return {};
        const pkg = JSON.parse(readFileSync(path.join(context.cwd, area, name, "package.json"), "utf8"));
        const runtime = new Set(Object.keys({ ...pkg.dependencies, ...pkg.peerDependencies }));
        const types = new Set([...runtime, ...Object.keys(pkg.devDependencies ?? {})]);
        function check(node) {
          if (!node.source) return;
          const typeOnly = node.importKind === "type" || node.exportKind === "type";
          if (!allowedWorkspaceImport(parts.join("/"), node.source.value, typeOnly ? types : runtime))
            context.report({
              node,
              message: "Импорт вне границ " + pkg.name + ": " + (node.source.value ?? "динамический путь"),
            });
        }
        return {
          ImportDeclaration: check,
          ExportAllDeclaration: check,
          ExportNamedDeclaration: check,
          ImportExpression: check,
        };
      },
    },
    dependencies: {
      meta: { type: "problem", schema: [] },
      create(context) {
        const root = path.resolve(context.cwd, "src");
        const local = (file) => path.relative(root, file).split(path.sep).join("/");
        const from = local(context.filename);
        if (from.startsWith("../")) return {};
        function check(node) {
          const spec = node.source?.value;
          if (typeof spec === "string" && spec.split("/").slice(0, 2).join("/") === "@context/browser") {
            context.report({ node, message: "Next.js не импортирует браузерное приложение" });
            return;
          }
          if (!spec || (!spec.startsWith("@/") && !spec.startsWith("."))) return;
          const to = local(
            spec.startsWith("@/")
              ? path.resolve(root, spec.slice(2))
              : path.resolve(path.dirname(context.filename), spec),
          );
          const typeOnly =
            node.importKind === "type" ||
            node.exportKind === "type" ||
            (node.specifiers?.length &&
              node.specifiers.every((s) => s.importKind === "type" || s.exportKind === "type"));
          if (!canImport(from, to, typeOnly))
            context.report({ node, message: "Недопустимая зависимость FSD " + from + " → " + to });
        }
        return {
          ImportDeclaration: check,
          ExportNamedDeclaration: check,
          ExportAllDeclaration: check,
          ImportExpression: check,
        };
      },
    },
  },
};
