export type DocumentStatus = "queued" | "parsing" | "embedding" | "ready" | "failed";

export type DocumentDto = {
  id: string;
  title: string;
  mime: string;
  sizeBytes: number;
  status: string;
  error: string | null;
  pageCount: number | null;
  chunkCount: number;
  demo: boolean;
  createdAt: string;
};
