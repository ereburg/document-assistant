import "server-only";

import { createHash } from "node:crypto";
import { EMBEDDING_DIMENSIONS } from "@/server/db/constants";
import type { Env } from "@/server/config/env";
import { getEnv } from "@/server/config/env";
import { openRouterEmbeddings } from "@/server/llm/openrouter";
import { embeddingModelId, platformConfigured } from "@/server/llm/profiles";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { embed, embedMany } from "ai";

export type EmbeddingBatch = {
  embeddings: Array<number[] | null>;
  tokens: number;
  model: string;
  degraded: boolean;
};

export type EmbeddingProvider = {
  id: string;
  model: string;
  embedDocuments(texts: string[]): Promise<EmbeddingBatch>;
  embedQuery(text: string): Promise<{ embedding: number[] | null; tokens: number; degraded: boolean }>;
};

function assertDimensions(vectors: number[][]) {
  for (const vector of vectors) {
    if (vector.length !== EMBEDDING_DIMENSIONS) {
      throw new Error("embedding_dimension_mismatch");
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
      return {
        embeddings: texts.map((text) => localEmbedding(text)),
        tokens: 0,
        model: "local-hash",
        degraded: false,
      };
    },
    async embedQuery(text) {
      return { embedding: localEmbedding(text), tokens: 0, degraded: false };
    },
  };
}

function compatibleProvider(env: Env, modelId: string): EmbeddingProvider {
  const baseURL = env.EMBEDDING_BASE_URL;
  const apiKey = env.EMBEDDING_API_KEY;
  if (!baseURL || !apiKey) {
    throw new Error("embedding_unavailable");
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
      if (texts.length === 0) return { embeddings: [], tokens: 0, model: modelId, degraded: false };
      try {
        const result = await embedMany({ model: documentModel, values: texts });
        assertDimensions(result.embeddings);
        return {
          embeddings: result.embeddings,
          tokens: result.usage.tokens,
          model: modelId,
          degraded: false,
        };
      } catch {
        return { embeddings: texts.map(() => null), tokens: 0, model: modelId, degraded: true };
      }
    },
    async embedQuery(text) {
      try {
        const result = await embed({ model: queryModel, value: text });
        assertDimensions([result.embedding]);
        return { embedding: result.embedding, tokens: result.usage.tokens, degraded: false };
      } catch {
        return { embedding: null, tokens: 0, degraded: true };
      }
    },
  };
}

function platformProvider(): EmbeddingProvider {
  const modelId = embeddingModelId();
  return {
    id: "platform-embed",
    model: "platform-embed",
    async embedDocuments(texts) {
      if (texts.length === 0) return { embeddings: [], tokens: 0, model: "platform-embed", degraded: false };
      try {
        const result = await openRouterEmbeddings(texts, modelId);
        assertDimensions(result.embeddings);
        return {
          embeddings: result.embeddings,
          tokens: result.tokens,
          model: "platform-embed",
          degraded: false,
        };
      } catch {
        return { embeddings: texts.map(() => null), tokens: 0, model: "platform-embed", degraded: true };
      }
    },
    async embedQuery(text) {
      try {
        const result = await openRouterEmbeddings([text], modelId);
        const embedding = result.embeddings[0] ?? null;
        if (!embedding) return { embedding: null, tokens: 0, degraded: true };
        assertDimensions([embedding]);
        return { embedding, tokens: result.tokens, degraded: false };
      } catch {
        return { embedding: null, tokens: 0, degraded: true };
      }
    },
  };
}

export function getEmbeddingProvider(): EmbeddingProvider {
  const env = getEnv();
  if (env.EMBEDDING_PROVIDER === "local") return localProvider();
  if (platformConfigured()) return platformProvider();
  if (env.EMBEDDING_BASE_URL && env.EMBEDDING_API_KEY && env.EMBEDDING_PROVIDER === "openai-compatible") {
    return compatibleProvider(env, env.EMBEDDING_MODEL);
  }
  return localProvider();
}
