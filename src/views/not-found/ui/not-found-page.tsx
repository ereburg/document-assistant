import Link from "next/link";
import { routes } from "@/shared/config/routes";
import { Button } from "@/shared/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/shared/ui/empty";

export function NotFoundPage() {
  return (
    <div className="flex flex-1 items-center justify-center px-6">
      <Empty>
        <EmptyHeader>
          <EmptyTitle>Страница не найдена</EmptyTitle>
          <EmptyDescription>Такого адреса нет. Вернитесь в чат или к документам.</EmptyDescription>
        </EmptyHeader>
        <div className="flex gap-2">
          <Button asChild>
            <Link href={routes.chat}>В чат</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href={routes.documents}>К документам</Link>
          </Button>
        </div>
      </Empty>
    </div>
  );
}
