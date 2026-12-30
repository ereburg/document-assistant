import { UploadReport as Report } from "@context/ui/upload-report";
import type { useUploadDocument } from "../model/use-upload-document";

export function UploadReport({ uploader }: { uploader: ReturnType<typeof useUploadDocument> }) {
  const { rows, busy, retry, dismiss } = uploader;
  if (busy && rows.length === 1) return null;
  return (
    <Report
      rows={rows.map(({ file, ...row }) => ({ ...row, retryable: !!file }))}
      busy={busy}
      retry={retry}
      dismiss={dismiss}
    />
  );
}
