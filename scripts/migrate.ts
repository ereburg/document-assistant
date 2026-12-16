import { ensureDatabase } from "../src/server/db/bootstrap";

await ensureDatabase();
console.log("migrations applied");
process.exit(0);
