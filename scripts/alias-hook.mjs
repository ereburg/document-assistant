import { existsSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const root = process.cwd();

function withTypeScriptExtension(file) {
  if (existsSync(`${file}.ts`)) return `${file}.ts`;
  if (existsSync(`${file}.tsx`)) return `${file}.tsx`;
  if (existsSync(path.join(file, "index.ts"))) return path.join(file, "index.ts");
  return file;
}

export async function resolve(specifier, context, nextResolve) {
  if (specifier === "server-only") {
    return nextResolve(pathToFileURL(path.join(root, "src/server/test-server-only.ts")).href, context);
  }
  if (specifier.startsWith("@/")) {
    const file = withTypeScriptExtension(path.join(root, "src", specifier.slice(2)));
    return nextResolve(pathToFileURL(file).href, context);
  }
  if ((specifier.startsWith("./") || specifier.startsWith("../")) && !path.extname(specifier)) {
    const parentPath = context.parentURL ? new URL(context.parentURL).pathname : root;
    const file = withTypeScriptExtension(path.join(path.dirname(parentPath), specifier));
    if (file.endsWith(".ts") || file.endsWith(".tsx")) return nextResolve(pathToFileURL(file).href, context);
  }
  return nextResolve(specifier, context);
}
