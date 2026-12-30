import { handoutPage } from "@context/core/demo-scan";
import { demoScanName } from "@context/demo-data";
import { ocrLayer } from "@/entities/document";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { withApiUser } from "../lib/require-api-user";
import { visibleDocumentsFilter } from "@/server/auth/visible-documents";
import { getDb } from "@/server/db/client";
import { documents, ocrPages } from "@/server/db/schema";
export const GET = withApiUser(async (request, user, context: { params: Promise<{ id: string }> }) => {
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

  const [row] = await getDb()
    .select({ layer: ocrPages.layer, demo: documents.isDemoCorpus, title: documents.title })
    .from(ocrPages)
    .innerJoin(documents, eq(ocrPages.documentId, documents.id))
    .where(
      and(
        eq(documents.id, id.data),
        eq(ocrPages.page, page.data),
        eq(documents.status, "ready"),
        visibleDocumentsFilter(user.id),
      ),
    );
  if (!row) return new Response(null, { status: 404, headers });
  // Old seeded databases keep their chunk IDs and citation references.
  if (row.demo && row.title === demoScanName && page.data === 2) {
    const { layer, text } = handoutPage(ocrLayer.parse(row.layer));
    return Response.json({ ...layer, text }, { headers });
  }
  return Response.json(row.layer, { headers });
});
