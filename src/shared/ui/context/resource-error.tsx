import { RefreshCw } from "lucide-react";
import { Button } from "@/shared/ui/context/button";

export function ResourceError({ message, retry }: { message: string; retry?: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/40 bg-card p-4 text-sm"
    >
      <span className="min-w-0 text-destructive wrap-anywhere">{message}</span>
      {retry && (
        <Button type="button" variant="outline" size="sm" onClick={retry}>
          <RefreshCw />
          Повторить
        </Button>
      )}
    </div>
  );
}
