import type { UIMessage } from "ai";
import type { CitationSource } from "@/entities/source/@x/chat-message";

export type ChatMetadata = {
  firstTokenMs?: number;
  documentIds?: string[];
  missingSources?: number[];
  profileId?: string;
  profileLabel?: string;
  isFree?: boolean;
  provider?: string;
  model?: string;
  inputTokens?: number;
  outputTokens?: number;
  costRub?: number;
  latencyMs?: number;
  retrievalMs?: number;
  usageMissing?: boolean;
  aborted?: boolean;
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

export type { CitationSource };
export { NO_ANSWER } from "./no-answer";
