import { resourceKey } from "@/shared/lib/resource-key";
const all = resourceKey("/api/chats");
export const historyKeys = { all, search: (term: string) => [...all, term] as const };
