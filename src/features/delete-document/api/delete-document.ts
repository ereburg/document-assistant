import { readApiError } from "@/shared/api/errors";

export async function deleteDocument(id: string) {
  const response = await fetch(`/api/documents/${id}`, { method: "DELETE" });
  if (!response.ok) throw new Error(await readApiError(response, "Не удалось удалить документ"));
}

export async function retryDocument(id: string) {
  const response = await fetch(`/api/documents/${id}/retry`, { method: "POST" });
  if (!response.ok) throw new Error(await readApiError(response, "Не удалось повторить обработку"));
}
