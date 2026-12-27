import { Alert, AlertDescription, AlertTitle } from "@/shared/ui/context/alert";
import { Button } from "@/shared/ui/context/button";
import type { ChatUIMessage } from "@/entities/chat-message/model/types";

export type Approval = (args: { id: string; approved: boolean; reason?: string }) => void;

export function LeadApproval({
  part,
  addToolApprovalResponse,
}: {
  part: ChatUIMessage["parts"][number];
  addToolApprovalResponse: Approval;
}) {
  if (part.type !== "tool-create_lead") return null;
  if (part.state === "approval-requested") {
    return (
      <Alert>
        <AlertTitle>Отправить заявку?</AlertTitle>
        <AlertDescription>
          {part.input.name}, {part.input.contact}. {part.input.summary}
        </AlertDescription>
        <div className="col-start-2 flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            onClick={() => addToolApprovalResponse({ id: part.approval.id, approved: true })}
          >
            Отправить
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() =>
              addToolApprovalResponse({
                id: part.approval.id,
                approved: false,
                reason: "Пользователь отменил заявку",
              })
            }
          >
            Не отправлять
          </Button>
        </div>
      </Alert>
    );
  }
  if (part.state === "output-available") {
    return (
      <p className="text-sm text-muted-foreground">
        {part.output.webhookStatus === "sent"
          ? "Заявка отправлена."
          : part.output.webhookStatus === "failed"
            ? "Система отклонила заявку."
            : "Доставка пока не подтверждена. Не отправляйте заявку повторно."}
      </p>
    );
  }
  if (part.state === "output-denied") {
    return <p className="text-sm text-muted-foreground">Заявка не отправлена.</p>;
  }
  return null;
}
