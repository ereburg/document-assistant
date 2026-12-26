import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { DEMO_SESSION_ID } from "@/lib/db/constants";
import { getDb } from "@/lib/db/client";
import { documents } from "@/lib/db/schema";
import { readUpload } from "@/lib/ingest/storage";
import { getSessionId } from "@/lib/session";
import { withRequest } from "@/lib/request-context";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  return withRequest(request, async () => {
    const id = z
      .string()
      .uuid()
      .safeParse((await context.params).id);
    const missing = () =>
      new Response(null, { status: 404, headers: { "Cache-Control": "private, no-store" } });
    if (!id.success) return missing();
    const sessionId = await getSessionId();
    const [row] = await getDb()
      .select({ id: documents.id })
      .from(documents)
      .where(
        and(
          eq(documents.id, id.data),
          inArray(documents.sessionId, [sessionId, DEMO_SESSION_ID]),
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
}
