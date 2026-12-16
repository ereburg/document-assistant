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
