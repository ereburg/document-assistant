export { documentKind, documentStatusText, documentStatusVariant, isProcessingStatus } from "./model/status";
export type { DocumentDetailDto, DocumentDto, DocumentStatus } from "./model/types";
export {
  documentKeys,
  fetchDocument,
  fetchDocuments,
  useDocumentQuery,
  useDocumentsQuery,
} from "./api/documents-query";
