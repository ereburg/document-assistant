import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, expect, it } from "bun:test";
import { localEnv, localModel } from "./local";

let home: string;
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "local-launch-"));
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

function file(path: string) {
  const name = join(home, path);
  mkdirSync(dirname(name), { recursive: true });
  writeFileSync(name, "");
  return name;
}

it("uses the latest LM Studio engine and requires both Qwen shards", () => {
  const engine = ".lmstudio/extensions/backends/llama.cpp-mac-arm64-";
  file(engine + "2.9.0/llama-server");
  const binary = file(engine + "2.10.0/llama-server");
  const prefix =
    ".cache/huggingface/hub/models--unsloth--Qwen4-35B-A3B-GGUF/snapshots/abc/UD-Q4_K_M/Qwen4-35B-A3B-UD-Q4_K_M-";
  const weights = file(prefix + "00001-of-00002.gguf");
  expect(() => localModel(home, {})).toThrow("LOCAL_GGUF");
  file(prefix + "00002-of-00002.gguf");
  expect(localModel(home, {})).toMatchObject({ binary, weights });
});

it("supports explicit paths with spaces", () => {
  const weights = file("My models/model.gguf");
  const binary = file("My engine/llama-server");
  expect(localModel(home, { LOCAL_GGUF: weights, LOCAL_LLAMA_SERVER: binary })).toEqual({
    binary,
    weights,
    alias: "local-gguf",
  });
});

it("does not migrate a remote database or use remote inference settings", () => {
  const env = { DATABASE_URL: "postgres://remote/db", OPENAI_COMPATIBLE_API_KEY: "cloud-key" };
  const result = localEnv(env, "test-model");
  expect(new URL(result.DATABASE_URL).hostname).toBe("127.0.0.1");
  expect(result.OPENAI_COMPATIBLE_BASE_URL).toBe("http://127.0.0.1:8000/v1");
  expect(result.OPENAI_COMPATIBLE_API_KEY).not.toBe(env.OPENAI_COMPATIBLE_API_KEY);
  expect(result.OPENAI_COMPATIBLE_MODEL).toBe("test-model");
  expect(result.EMBEDDING_PROVIDER).toBe("local");
  expect(env.DATABASE_URL).toBe("postgres://remote/db");
});
