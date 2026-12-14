import type { Metadata } from "next";
import { DocumentsBrowser } from "@/components/documents-browser";

export const metadata: Metadata = { title: "Документы" };

export default function DocumentsPage() {
  return <DocumentsBrowser />;
}
