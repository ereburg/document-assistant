"use client";

import { cn } from "@/shared/lib/cn";
import { Progress } from "@/shared/ui/progress";
import { Spinner } from "@/shared/ui/spinner";
import { useUploadSession } from "../model/upload-session";

export function UploadBusy({
  className,
  showProgress = false,
}: {
  className?: string;
  showProgress?: boolean;
}) {
  const session = useUploadSession();
  if (!session.active) return null;

  return (
    <div
      role="status"
      aria-label="Загрузка файла"
      aria-live="polite"
      className={cn("flex min-w-0 items-center gap-2 text-sm text-muted-foreground", className)}
    >
      <Spinner aria-hidden className="text-foreground" />
      <span className="shrink-0 font-medium text-foreground">Загрузка файла…</span>
      {session.fileName ? <span className="min-w-0 truncate">{session.fileName}</span> : null}
      {showProgress ? (
        <Progress
          value={(session.progress ?? 0) * 100}
          className="ml-auto w-28"
          aria-label="Ход загрузки файла"
        />
      ) : null}
    </div>
  );
}
