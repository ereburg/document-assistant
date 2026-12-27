import { expect, it } from "bun:test";
import { ensureDatabase } from "@/server/db/bootstrap";
import { deliverLead } from "./deliver-lead";
it("reserves each approved operation only once", async () => {
  process.env.EMBEDDING_PROVIDER = "local";
  delete process.env.LEAD_WEBHOOK_URL;
  await ensureDatabase();
  const input = {
    operationKey: crypto.randomUUID(),
    requestId: "test",
    externalChatId: "none",
    userId: "demo",
    name: "Тест",
    contact: "123",
    summary: "Запись",
  };
  const results = await Promise.all([deliverLead(input), deliverLead(input)]);
  expect(results.map((r) => r.webhookStatus).sort()).toEqual(["duplicate", "stored"]);
}, 30000);
