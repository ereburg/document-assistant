import "server-only";

export type ChunkDraft = {
  content: string;
  heading: string | null;
  page: number | null;
  tokenCount: number;
};

export type ChunkPage = {
  page: number | null;
  text: string;
};

type Piece = {
  kind: "heading" | "paragraph";
  text: string;
  page: number | null;
};

const MARKDOWN_HEADING = /^(#{1,6})\s+(\S.*)$/;

export function estimateTokens(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return Math.max(1, Math.ceil(trimmed.length / 4));
}

export function isHeadingLine(line: string): boolean {
  const trimmed = line.trim();
  if (MARKDOWN_HEADING.test(trimmed)) return true;
  if (trimmed.length < 4 || trimmed.length > 60) return false;
  if (!/^[\p{L}\p{N} «»"'()/-]+$/u.test(trimmed)) return false;
  const letters = trimmed.replace(/[^\p{L}]/gu, "");
  if (letters.length < 4) return false;
  return letters === letters.toLocaleUpperCase("ru");
}

export function headingLabel(line: string): string {
  const match = line.trim().match(MARKDOWN_HEADING);
  return (match?.[2] ?? line).trim();
}

function splitLongParagraph(text: string, size: number): string[] {
  if (text.length <= size) return [text];
  const parts: string[] = [];
  let rest = text.trim();
  while (rest.length > size) {
    let cut = rest.lastIndexOf(" ", size);
    if (cut < Math.floor(size * 0.5)) cut = size;
    parts.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}

function piecesFromPage(page: ChunkPage): Piece[] {
  const blocks = page.text.split(/\n{2,}/);
  const pieces: Piece[] = [];
  for (const block of blocks) {
    const lines = block
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
    let paragraph: string[] = [];
    const flushParagraph = () => {
      if (!paragraph.length) return;
      pieces.push({ kind: "paragraph", text: paragraph.join(" "), page: page.page });
      paragraph = [];
    };
    for (const line of lines) {
      if (isHeadingLine(line)) {
        flushParagraph();
        pieces.push({ kind: "heading", text: headingLabel(line), page: page.page });
        continue;
      }
      paragraph.push(line);
    }
    flushParagraph();
  }
  return pieces;
}

function overlapTail(text: string, overlap: number): string {
  if (overlap <= 0 || text.length <= overlap) return "";
  const slice = text.slice(-overlap);
  const space = slice.indexOf(" ");
  return (space === -1 ? slice : slice.slice(space + 1)).trim();
}

export function chunkPages(pages: ChunkPage[], options: { size: number; overlap: number }): ChunkDraft[] {
  const size = options.size;
  const overlap = Math.max(0, Math.min(options.overlap, size - 1));
  const pieces = pages.flatMap(piecesFromPage);
  const chunks: ChunkDraft[] = [];
  let parts: string[] = [];
  let heading: string | null = null;
  let page: number | null = null;
  let activeHeading: string | null = null;

  const body = () => parts.join("\n\n").trim();

  const emit = (dropOverlap: boolean) => {
    const content = body();
    parts = [];
    if (!content) return;
    chunks.push({
      content,
      heading,
      page,
      tokenCount: estimateTokens(content),
    });
    if (!dropOverlap) {
      const tail = overlapTail(content, overlap);
      if (tail && tail !== content) parts = [tail];
    }
  };

  for (const piece of pieces) {
    if (piece.kind === "heading") {
      emit(true);
      activeHeading = piece.text;
      heading = activeHeading;
      page = piece.page;
      parts = [piece.text];
      continue;
    }

    const pageChanged = parts.length > 0 && page !== null && piece.page !== null && piece.page !== page;
    if (pageChanged) emit(true);

    heading = activeHeading;
    page = piece.page;
    for (const part of splitLongParagraph(piece.text, size)) {
      const candidate = body() ? `${body()}\n\n${part}` : part;
      if (body() && candidate.length > size) emit(false);
      heading = activeHeading;
      page = piece.page;
      parts.push(part);
    }
  }

  emit(true);
  return chunks.filter((chunk) => chunk.content.length > 0);
}
