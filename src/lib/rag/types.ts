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
  flagged: boolean;
};

export type ChatMetadata = {
  documentIds?: string[];
  provider?: string;
  model?: string;
  inputTokens?: number;
  outputTokens?: number;
  costRub?: number;
  latencyMs?: number;
  retrievalMs?: number;
  firstTokenMs?: number;
  usageMissing?: boolean;
  aborted?: boolean;
  missingSources?: number[];
  toolsUnavailable?: boolean;
};

export type ChatDataParts = {
  citations: CitationSource[];
};

export type ChatUIMessage = UIMessage<
  ChatMetadata,
  ChatDataParts,
  {
    create_lead: {
      input: { name: string; contact: string; summary: string };
      output: { webhookStatus: string };
    };
  }
>;

export const NO_ANSWER = "в документах этого нет";
