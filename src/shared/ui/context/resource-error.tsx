import { RefreshCw } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { Alert } from "@/shared/ui/feedback";

export function ResourceError({ message, retry }: { message: string; retry?: () => void }) {
  return (
    <Alert
      tone="error"
      actions={
        retry && (
          <Button type="button" variant="outline" size="sm" onClick={retry}>
            <RefreshCw />
            Повторить
          </Button>
        )
      }
    >
      {message}
    </Alert>
  );
}
