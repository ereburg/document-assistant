import { demoReadiness } from "../src/server/ingest/demo-readiness";
import { ensureDatabase } from "../src/server/db/bootstrap";
import { seedDemoCorpus } from "../src/server/ingest/seed-demo";

await ensureDatabase();
await seedDemoCorpus();
const { status } = await demoReadiness();
console.log("demo corpus", status);
process.exit(status === "ready" ? 0 : 1);
