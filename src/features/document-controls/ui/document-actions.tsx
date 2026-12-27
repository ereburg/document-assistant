import { useRef } from "react";
import Link from "next/link";
import { DropdownMenu } from "radix-ui";
import { Ellipsis, FileText, MessageSquare, Trash2 } from "lucide-react";
import type { DocumentState } from "@/entities/chat-message/model/contracts";
import { Button } from "@/shared/ui/context/button";

export function DocumentActions({
  row,
  remove,
}: {
  row: DocumentState & { demo?: boolean };
  remove: () => void;
}) {
  const confirm = useRef(false);
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild>
        <Button size="icon" variant="ghost" title="Действия" aria-label={`Действия с файлом «${row.title}»`}>
          <Ellipsis />
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          className="file-menu"
          align="end"
          sideOffset={4}
          collisionPadding={8}
          onCloseAutoFocus={() => {
            // Let the menu return focus to its trigger before opening confirmation.
            if (confirm.current) {
              confirm.current = false;
              queueMicrotask(remove);
            }
          }}
        >
          <DropdownMenu.Item asChild>
            <Link href={"/documents/" + row.id}>
              <FileText />
              Открыть документ
            </Link>
          </DropdownMenu.Item>
          {row.status === "ready" && (
            <DropdownMenu.Item asChild>
              <Link href={"/chat?document=" + encodeURIComponent(row.id)}>
                <MessageSquare />
                Спросить по файлу
              </Link>
            </DropdownMenu.Item>
          )}
          {!row.demo && (
            <DropdownMenu.Item
              className="text-destructive"
              onSelect={() => {
                confirm.current = true;
              }}
            >
              <Trash2 />
              Удалить
            </DropdownMenu.Item>
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
