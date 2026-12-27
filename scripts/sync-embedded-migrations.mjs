import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const folder = path.join(process.cwd(), "drizzle");
const names = (await readdir(folder)).filter((name) => name.endsWith(".sql")).sort();
const files = await Promise.all(
  names.map(async (name) => ({ name, sql: await readFile(path.join(folder, name), "utf8") })),
);
const body = `// Generated from drizzle/*.sql so the hosted build does not depend on the working directory.\nexport const embeddedMigrations: { name: string; sql: string }[] = ${JSON.stringify(files)};\n`;
await writeFile(path.join(process.cwd(), "src/server/db/embedded-migrations.ts"), body);
