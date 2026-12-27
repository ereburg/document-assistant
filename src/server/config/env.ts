import { demoPolicy } from "@/server/config/demo-mode";
import { MAX_USER_DOCUMENTS } from "../documents/limits";
import "server-only";

import { z } from "zod";
import { EMBEDDING_DIMENSIONS } from "../db/constants";

const emptyToUndefined = (value: unknown) => (value === "" || value === undefined ? undefined : value);

const optionalText = z.preprocess(emptyToUndefined, z.string().min(1).optional());

const numberFromEnv = (fallback: number) =>
  z.preprocess(emptyToUndefined, z.coerce.number().default(fallback));

const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  LOG_LEVEL: z.preprocess(emptyToUndefined, z.string().min(1).default("info")),
  EMBEDDING_DIMENSIONS: numberFromEnv(EMBEDDING_DIMENSIONS),
  EMBEDDING_PROVIDER: z.preprocess(
    emptyToUndefined,
    z.enum(["openai-compatible", "local"]).default("openai-compatible"),
  ),
  EMBEDDING_BASE_URL: optionalText,
  EMBEDDING_API_KEY: optionalText,
  EMBEDDING_MODEL: z.preprocess(emptyToUndefined, z.string().min(1).default("text-embedding")),
  EMBEDDING_QUERY_MODEL: optionalText,
  YANDEX_API_KEY: optionalText,
  YANDEX_FOLDER_ID: optionalText,
  YANDEX_MODEL: z.preprocess(emptyToUndefined, z.string().min(1).default("yandexgpt/latest")),
  GIGACHAT_AUTH_KEY: optionalText,
  GIGACHAT_SCOPE: z.preprocess(emptyToUndefined, z.string().min(1).default("GIGACHAT_API_PERS")),
  GIGACHAT_AUTH_URL: z.preprocess(
    emptyToUndefined,
    z.string().url().default("https://ngw.devices.sberbank.ru:9443/api/v2/oauth"),
  ),
  GIGACHAT_BASE_URL: z.preprocess(emptyToUndefined, z.string().url().default("https://api.giga.chat/v1")),
  GIGACHAT_MODEL: z.preprocess(emptyToUndefined, z.string().min(1).default("GigaChat")),
  OPENAI_COMPATIBLE_BASE_URL: optionalText,
  OPENAI_COMPATIBLE_API_KEY: optionalText,
  OPENAI_COMPATIBLE_MODEL: z.preprocess(emptyToUndefined, z.string().min(1).default("gpt-4o-mini")),
  OLLAMA_BASE_URL: z.preprocess(emptyToUndefined, z.string().url().default("http://ollama:11434/v1")),
  OLLAMA_MODEL: z.preprocess(emptyToUndefined, z.string().min(1).default("qwen2.5:7b")),
  LLM_PROVIDER: z.preprocess(
    emptyToUndefined,
    z.enum(["auto", "yandex", "gigachat", "openai-compatible", "ollama"]).default("auto"),
  ),
  LEAD_WEBHOOK_URL: z.preprocess(emptyToUndefined, z.string().url().optional()),
  DAILY_LIMIT_RUB: numberFromEnv(50),
  STORAGE_BUDGET_BYTES: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER).default(1073741824),
  ),
  MAX_UPLOAD_BYTES: numberFromEnv(10 * 1024 * 1024),
  RETRIEVAL_TOP_K: numberFromEnv(6),
  RETRIEVAL_MIN_SIMILARITY: numberFromEnv(0.25),
  CHUNK_SIZE: numberFromEnv(800),
  CHUNK_OVERLAP: numberFromEnv(150),
  EMBED_BATCH_SIZE: numberFromEnv(16),
  TOOL_APPROVAL_SECRET: optionalText,
  BETTER_AUTH_SECRET: optionalText,
  BETTER_AUTH_URL: optionalText,
  GITHUB_CLIENT_ID: optionalText,
  GITHUB_CLIENT_SECRET: optionalText,
  GOOGLE_CLIENT_ID: optionalText,
  GOOGLE_CLIENT_SECRET: optionalText,
  DEMO_USER_EMAIL: optionalText,
  DEMO_USER_PASSWORD: optionalText,
  ENCRYPTION_KEY: optionalText,
  PREVIOUS_ENCRYPTION_KEY: optionalText,
  PREVIOUS_ENCRYPTION_SECRET: optionalText,
  OPENROUTER_RPM_LIMIT: z.preprocess(emptyToUndefined, z.coerce.number().int().min(0).max(20).default(10)),
  OPENROUTER_RPD_LIMIT: z.preprocess(emptyToUndefined, z.coerce.number().int().min(0).max(50).default(50)),
  OPENROUTER_API_KEY: optionalText,
  OPENROUTER_PRIMARY_MODEL: optionalText,
  OPENROUTER_FALLBACK_MODELS: optionalText,
  OPENROUTER_EMBEDDING_MODEL: optionalText,
  FREE_RPM_LIMIT: numberFromEnv(10),
  FREE_RPD_LIMIT: numberFromEnv(50),
  UPLOAD_RPD_LIMIT: numberFromEnv(MAX_USER_DOCUMENTS),
  PROBE_RPD_LIMIT: numberFromEnv(8),
  DEMO_RPM_LIMIT: numberFromEnv(10),
});

export type Env = z.infer<typeof envSchema>;

let cached: Env | null = null;

export function getEnv(): Env {
  if (cached) return cached;
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const message = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid environment: ${message}`);
  }
  if (parsed.data.EMBEDDING_DIMENSIONS !== EMBEDDING_DIMENSIONS) {
    throw new Error(
      `EMBEDDING_DIMENSIONS=${parsed.data.EMBEDDING_DIMENSIONS} does not match the vector(${EMBEDDING_DIMENSIONS}) column. Change the schema and add a migration before using another embedding size.`,
    );
  }
  if (parsed.data.CHUNK_OVERLAP >= parsed.data.CHUNK_SIZE) {
    throw new Error("CHUNK_OVERLAP must be smaller than CHUNK_SIZE");
  }
  const policy = demoPolicy();
  if (policy.active) {
    parsed.data.EMBEDDING_PROVIDER = "local";
    parsed.data.OPENAI_COMPATIBLE_BASE_URL = undefined;
    parsed.data.LEAD_WEBHOOK_URL = undefined;
  }
  if (!policy.sharedOpenRouter) parsed.data.OPENROUTER_API_KEY = undefined;
  cached = parsed.data;
  return cached;
}

export function resetEnvCache() {
  cached = null;
}
