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

export default {
  meta: { name: "fsd" },
  rules: {
    dependencies: {
      meta: { type: "problem", schema: [] },
      create(context) {
        const root = path.resolve(context.cwd, "src");
        const local = (file) => path.relative(root, file).split(path.sep).join("/");
        const from = local(context.filename);
        if (from.startsWith("../")) return {};
        function check(node) {
          const spec = node.source?.value;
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
