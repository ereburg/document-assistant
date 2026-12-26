import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { DEMO_SESSION_ID } from "@/lib/db/constants";
import { getDb } from "@/lib/db/client";
import { documents, ocrPages } from "@/lib/db/schema";
import { getSessionId } from "@/lib/session";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const id = z
    .string()
    .uuid()
    .safeParse((await context.params).id);
  const page = z.coerce
    .number()
    .int()
    .positive()
    .max(2147483647)
    .safeParse(new URL(request.url).searchParams.get("page"));
  const headers = { "Cache-Control": "private, no-store" };
  if (!id.success || !page.success) return new Response(null, { status: 400, headers });
  const sessionId = await getSessionId();
  const [row] = await getDb()
    .select({ layer: ocrPages.layer })
    .from(ocrPages)
    .innerJoin(documents, eq(ocrPages.documentId, documents.id))
    .where(
      and(
        eq(documents.id, id.data),
        eq(ocrPages.page, page.data),
        eq(documents.status, "ready"),
        inArray(documents.sessionId, [sessionId, DEMO_SESSION_ID]),
      ),
    );
  return row ? Response.json(row.layer, { headers }) : new Response(null, { status: 404, headers });
}
