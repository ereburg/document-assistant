import { resourceKey } from "@/shared/lib/resource-key";
const base = "/api/documents";
const path = (id: string) => base + "/" + encodeURIComponent(id);
export const documentKeys = {
  list: resourceKey(base),
  detail: (id: string) => resourceKey(path(id)),
  ocr: (id: string, page: number) => resourceKey(path(id) + "/ocr?page=" + page),
};
