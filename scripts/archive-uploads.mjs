// Runs in the app container, reading only id and size from the database snapshot.
import { spawnSync } from "node:child_process";
import { createInterface } from "node:readline";
import { link, lstat, mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";

const root = process.env.UPLOADS_DIR;
if (!root?.startsWith("/")) throw Error("Set an absolute UPLOADS_DIR on the uploads volume");
const stage = await mkdtemp(join(root, ".backup-"));
try {
  for await (const line of createInterface({ input: process.stdin })) {
    const row = /^([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})\t(\d+)$/.exec(line);
    if (!row) throw Error("Unexpected document manifest");
    const [, id, bytes] = row;
    const target = join(stage, id);
    // A concurrent unlink is safe once linked. A missed delete race invalidates this snapshot.
    await link(join(root, id), target);
    const file = await lstat(target);
    if (!file.isFile() || file.size !== Number(bytes)) throw Error("Original does not match document size");
  }
  const tar = spawnSync("tar", ["-C", stage, "-cf", "-", "."], { stdio: ["ignore", "inherit", "inherit"] });
  if (tar.status !== 0) throw Error("Could not archive originals");
} finally {
  await rm(stage, { recursive: true, force: true });
}
