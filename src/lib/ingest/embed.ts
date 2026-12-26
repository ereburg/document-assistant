import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { embed, embedMany } from "ai";
import { createHash } from "node:crypto";
import { EMBEDDING_DIMENSIONS } from "@/lib/db/constants";
import type { Env } from "@/lib/env";
import { getEnv } from "@/lib/env";

export type EmbeddingBatch = {
  embeddings: number[][];
  tokens: number;
};

export type EmbeddingProvider = {
  id: string;
  model: string;
  embedDocuments(texts: string[]): Promise<EmbeddingBatch>;
  embedQuery(text: string): Promise<{ embedding: number[]; tokens: number }>;
};

function assertDimensions(vectors: number[][]) {
  for (const vector of vectors) {
    if (vector.length !== EMBEDDING_DIMENSIONS) {
      throw new Error(
        `Модель эмбеддингов вернула вектор длины ${vector.length}, а колонка vector(${EMBEDDING_DIMENSIONS}). Смените модель или размерность вместе с миграцией.`,
      );
    }
  }
}

export function localEmbedding(text: string, dimensions = EMBEDDING_DIMENSIONS): number[] {
  const vector = Array.from({ length: dimensions }, () => 0);
  const tokens = text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  const source = tokens.length > 0 ? tokens : [text];
  for (const token of source) {
    const digest = createHash("sha256").update(token).digest();
    for (let index = 0; index < dimensions; index += 1) {
      const byte = digest[index % digest.length] ?? 0;
      const sign = byte % 2 === 0 ? 1 : -1;
      vector[index] = (vector[index] ?? 0) + sign * (byte / 255 + 0.01);
    }
  }
  const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0)) || 1;
  return vector.map((value) => value / norm);
}

function localProvider(): EmbeddingProvider {
  return {
    id: "local",
    model: "local-hash",
    async embedDocuments(texts) {
      return { embeddings: texts.map((text) => localEmbedding(text)), tokens: 0 };
    },
    async embedQuery(text) {
      return { embedding: localEmbedding(text), tokens: 0 };
    },
  };
}

function compatibleProvider(env: Env, modelId: string): EmbeddingProvider {
  const baseURL = env.EMBEDDING_BASE_URL;
  const apiKey = env.EMBEDDING_API_KEY;
  if (!baseURL || !apiKey) {
    throw new Error(
      "Не заданы EMBEDDING_BASE_URL и EMBEDDING_API_KEY. Для проверки пайплайна без модели поставьте EMBEDDING_PROVIDER=local: такой поиск не семантический.",
    );
  }
  const provider = createOpenAICompatible({
    name: "embeddings",
    baseURL,
    apiKey,
  });
  const documentModel = provider.embeddingModel(modelId);
  const queryModel = provider.embeddingModel(env.EMBEDDING_QUERY_MODEL || modelId);
  return {
    id: "openai-compatible",
    model: modelId,
    async embedDocuments(texts) {
      if (texts.length === 0) return { embeddings: [], tokens: 0 };
      const result = await embedMany({
        model: documentModel,
        values: texts,
        abortSignal: AbortSignal.timeout(60000),
        maxRetries: 0,
      });
      assertDimensions(result.embeddings);
      return { embeddings: result.embeddings, tokens: result.usage.tokens };
    },
    async embedQuery(text) {
      const result = await embed({ model: queryModel, value: text, abortSignal: AbortSignal.timeout(30000) });
      assertDimensions([result.embedding]);
      return { embedding: result.embedding, tokens: result.usage.tokens };
    },
  };
}

export function getEmbeddingProvider(): EmbeddingProvider {
  const env = getEnv();
  if (env.EMBEDDING_PROVIDER === "local") return localProvider();
  return compatibleProvider(env, env.EMBEDDING_MODEL);
}
