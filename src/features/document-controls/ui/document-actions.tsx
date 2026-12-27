import { useRef } from "react";
import Link from "next/link";
import { Menu } from "@base-ui/react/menu";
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
  const trigger = useRef<HTMLButtonElement>(null);
  const confirm = useRef(false);
  return (
    <Menu.Root
      modal={false}
      onOpenChangeComplete={(open) => {
        if (!open && confirm.current) {
          confirm.current = false;
          // The native dialog restores focus to the element active on showModal.
          trigger.current?.focus({ preventScroll: true });
          remove();
        }
      }}
    >
      <Menu.Trigger
        ref={trigger}
        render={
          <Button
            size="icon"
            variant="ghost"
            title="Действия"
            aria-label={`Действия с файлом «${row.title}»`}
          />
        }
      >
        <Ellipsis />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="end" sideOffset={4} collisionPadding={8}>
          <Menu.Popup className="file-menu">
            <Menu.Group>
              <Menu.LinkItem closeOnClick render={<Link href={"/documents/" + row.id} />}>
                <FileText />
                Открыть документ
              </Menu.LinkItem>
              {row.status === "ready" && (
                <Menu.LinkItem
                  closeOnClick
                  render={<Link href={"/chat?document=" + encodeURIComponent(row.id)} />}
                >
                  <MessageSquare />
                  Спросить по файлу
                </Menu.LinkItem>
              )}
              {!row.demo && (
                <Menu.Item
                  className="text-destructive"
                  onClick={() => {
                    confirm.current = true;
                  }}
                >
                  <Trash2 />
                  Удалить
                </Menu.Item>
              )}
            </Menu.Group>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
