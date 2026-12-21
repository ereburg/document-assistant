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

export type DocumentDetailDto = {
  document: {
    id: string;
    title: string;
    mime: string;
    sizeBytes: number;
    status: string;
    error: string | null;
    pageCount: number | null;
    demo: boolean;
    createdAt: string;
  };
  chunks: Array<{
    id: string;
    idx: number;
    content: string;
    heading: string | null;
    page: number | null;
    tokenCount: number;
  }>;
};
