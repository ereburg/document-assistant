import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { withApiUser } from "../lib/require-api-user";
import { visibleDocumentsFilter } from "@/server/auth/visible-documents";
import { getDb } from "@/server/db/client";
import { documents } from "@/server/db/schema";
import { readUpload } from "@/server/ingest/storage";
export const GET = withApiUser(async (_request, user, context: { params: Promise<{ id: string }> }) => {
  const id = z
    .string()
    .uuid()
    .safeParse((await context.params).id);
  const missing = () =>
    new Response(null, { status: 404, headers: { "Cache-Control": "private, no-store" } });
  if (!id.success) return missing();

  const [row] = await getDb()
    .select({ id: documents.id })
    .from(documents)
    .where(
      and(
        eq(documents.id, id.data),
        visibleDocumentsFilter(user.id),
        eq(documents.mime, "application/pdf"),
        inArray(documents.status, ["ready", "failed"]),
      ),
    );
  if (!row) return missing();
  try {
    const bytes = await readUpload(row.id);
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'attachment; filename="document.pdf"',
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Cross-Origin-Resource-Policy": "same-origin",
      },
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return missing();
    throw error;
  }
});
