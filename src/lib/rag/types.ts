import type { UIMessage } from "ai";

export type CitationSource = {
  n: number;
  chunkId: string;
  documentId: string;
  documentTitle: string;
  heading: string | null;
  page: number | null;
  content: string;
  score: number;
};

export type ChatMetadata = {
  provider?: string;
  model?: string;
  inputTokens?: number;
  outputTokens?: number;
  costRub?: number;
  latencyMs?: number;
  retrievalMs?: number;
  usageMissing?: boolean;
  aborted?: boolean;
};

export type ChatDataParts = {
  citations: CitationSource[];
};

export type ChatUIMessage = UIMessage<ChatMetadata, ChatDataParts>;

export const NO_ANSWER = "в документах этого нет";
