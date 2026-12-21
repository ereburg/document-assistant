import { listChats } from "@/server/rag/history";
import { withApiUser } from "../lib/require-api-user";

export const GET = withApiUser(async (_request, user) => Response.json({ chats: await listChats(user.id) }));
