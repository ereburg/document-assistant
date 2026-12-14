import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { name?: unknown; contact?: unknown; summary?: unknown } | null;
  if (!body || typeof body.name !== "string" || typeof body.contact !== "string" || typeof body.summary !== "string") {
    return Response.json({ ok: false }, { status: 400 });
  }
  const id = crypto.randomUUID();
  logger.info({ crm: "bitrix24-mock", id, name: body.name }, "mock crm accepted lead");
  return Response.json({ ok: true, crm: "bitrix24-mock", id });
}
