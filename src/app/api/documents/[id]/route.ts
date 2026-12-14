import { and, asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { DEMO_SESSION_ID } from "@/lib/db/constants";
import { getDb } from "@/lib/db/client";
import { chunks, documents } from "@/lib/db/schema";
import { withRequest } from "@/lib/request-context";
import { getSessionId } from "@/lib/session";

export const dynamic = "force-dynamic";

const paramsSchema = z.object({ id: z.string().uuid() });

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  return withRequest(request, async () => {
    const parsed = paramsSchema.safeParse(await context.params);
    if (!parsed.success) return Response.json({ error: "Некорректный идентификатор" }, { status: 400 });
    const sessionId = await getSessionId();
    const db = getDb();
    const [document] = await db
      .select()
      .from(documents)
      .where(and(eq(documents.id, parsed.data.id), inArray(documents.sessionId, [sessionId, DEMO_SESSION_ID])));
    if (!document) return Response.json({ error: "Документ не найден" }, { status: 404 });
    const fragmentRows = await db
      .select({
        id: chunks.id,
        idx: chunks.idx,
        content: chunks.content,
        heading: chunks.heading,
        page: chunks.page,
        tokenCount: chunks.tokenCount,
      })
      .from(chunks)
      .where(eq(chunks.documentId, document.id))
      .orderBy(asc(chunks.idx));
    return Response.json({
      document: {
        ...document,
        demo: document.sessionId === DEMO_SESSION_ID,
        createdAt: document.createdAt.toISOString(),
      },
      chunks: fragmentRows,
    });
  });
}
