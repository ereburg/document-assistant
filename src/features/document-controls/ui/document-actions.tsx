import { DeleteIcon } from "@/shared/ui/icons";
import Link from "next/link";
import { DropdownMenu } from "@/shared/ui/feedback";
import { Ellipsis, FileText, MessageSquare } from "lucide-react";
import type { DocumentState } from "@/entities/document";
import { Button } from "@/shared/ui/button";

export function DocumentActions({
  row,
  remove,
}: {
  row: DocumentState & { demo?: boolean };
  remove: () => void;
}) {
  const label = "Действия с файлом «" + row.title + "»";
  return (
    <DropdownMenu
      label={label}
      trigger={
        <Button size="icon" variant="ghost" aria-label={label}>
          <Ellipsis />
        </Button>
      }
    >
      <Link role="menuitem" tabIndex={-1} href={"/documents/" + row.id}>
        <FileText />
        Открыть документ
      </Link>
      {row.status === "ready" && (
        <Link
          role="menuitem"
          tabIndex={-1}
          href={
            "/chat?document=" +
            encodeURIComponent(row.id) +
            (row.demo ? "&space=examples" : "&space=personal")
          }
        >
          <MessageSquare />
          Спросить по файлу
        </Link>
      )}
      {!row.demo && (
        <>
          <hr />
          <button type="button" role="menuitem" tabIndex={-1} data-danger="" onClick={remove}>
            <DeleteIcon />
            Удалить
          </button>
        </>
      )}
    </DropdownMenu>
  );
}
