export const routes = {
  chat: "/chat",
  documents: "/documents",
  expenses: "/expenses",
  document: (id: string) => `/documents/${id}`,
  chatSession: (id: string) => `/chat/${id}`,
} as const;
