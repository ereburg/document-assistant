import { z } from "zod";
import { getDb } from "@/lib/db/client";
import { mockReceipts } from "@/lib/db/schema";
import { boundedBody } from "@/lib/body";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const operationKey = request.headers.get("idempotency-key");
  const body = await boundedBody(request, 65536)
    .then((response) => response.json())
    .catch(() => null);
  const schema = z.object({ name: z.string(), contact: z.string(), summary: z.string() });
  if (!operationKey || !/^[a-f0-9]{64}$/.test(operationKey) || !schema.safeParse(body).success) {
    return Response.json({ ok: false }, { status: 400 });
  }
  const [receipt] = await getDb()
    .insert(mockReceipts)
    .values({ operationKey })
    .onConflictDoUpdate({ target: mockReceipts.operationKey, set: { operationKey } })
    .returning({ id: mockReceipts.id });
  return Response.json({ ok: true, crm: "bitrix24-mock", id: receipt.id });
}
