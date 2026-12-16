export type ChunkDto = {
  id: string;
  idx: number;
  content: string;
  heading: string | null;
  page: number | null;
  tokenCount: number;
};
