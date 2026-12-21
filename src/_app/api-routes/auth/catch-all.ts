import { ensureDatabase } from "@/server/db/bootstrap";
import { getAuth } from "@/server/auth/auth";

async function handle(request: Request) {
  await ensureDatabase();
  return (await getAuth()).handler(request);
}

export const GET = handle;
export const POST = handle;
