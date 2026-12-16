import { ensureDatabase } from "../src/server/db/bootstrap";
import { seedDemoCorpus } from "../src/server/ingest/seed-demo";

await ensureDatabase();
await seedDemoCorpus();
console.log("demo corpus ready");
process.exit(0);
