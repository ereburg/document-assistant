import { ensureDatabase } from "@/server/db/bootstrap";
import { getAuth } from "@/server/auth/auth";
import { ensureDemoUser } from "@/server/auth/demo-user";

async function handle(request: Request) {
  await ensureDatabase();
  await ensureDemoUser();
  return (await getAuth()).handler(request);
}

export const GET = handle;
export const POST = handle;
export const PATCH = handle;
export const PUT = handle;
export const DELETE = handle;
