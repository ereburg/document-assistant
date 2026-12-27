"use client";

import { CalendarCheck } from "lucide-react";
import { Appear } from "@/shared/ui/appear";
import { Button } from "@/shared/ui/button";

type LeadInput = { name: string; contact: string; summary: string };

export function LeadApprovalCard({
  input,
  state,
  onApprove,
  onDeny,
}: {
  input: LeadInput;
  state: "approval-requested" | "output-available" | "output-denied" | "output-error" | string;
  onApprove: () => void;
  onDeny: () => void;
}) {
  const decided = state === "output-available" || state === "output-denied" || state === "output-error";
  const approved = state === "output-available";
  return (
    <Appear>
      <section
        className="mt-4 rounded-xl border border-border bg-card p-4 overlay-shadow"
        aria-label="Подтверждение заявки"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="flex size-8 items-center justify-center rounded-lg bg-brand-soft text-brand-soft-foreground">
              <CalendarCheck className="size-4" />
            </span>
            <h3 className="text-sm font-medium">Записать на приём?</h3>
          </div>
          <span
            className={`rounded-full px-2 py-0.5 text-xs ${decided ? "bg-secondary text-secondary-foreground" : "bg-warning-soft text-warning"}`}
          >
            {state === "approval-requested" ? "Нужно подтверждение" : approved ? "Подтверждено" : "Отклонено"}
          </span>
        </div>
        <div className="mt-3 grid gap-3 md:grid-cols-[minmax(0,1fr)_220px]">
          <p className="text-sm leading-6 text-muted-foreground">
            Ассистент подготовил заявку по вашей просьбе. Она уйдёт в клинику только после подтверждения.
          </p>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-lg bg-muted/70 px-3 py-2 text-sm">
            <dt className="text-muted-foreground">Имя</dt>
            <dd>{input.name}</dd>
            <dt className="text-muted-foreground">Контакт</dt>
            <dd className="font-mono text-[13px]">{input.contact}</dd>
            <dt className="text-muted-foreground">Пожелание</dt>
            <dd>{input.summary}</dd>
          </dl>
        </div>
        {state === "approval-requested" ? (
          <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-border pt-3">
            <p className="mr-auto text-xs text-muted-foreground">Ничего не отправится без вашего решения</p>
            <Button type="button" variant="ghost" size="sm" onClick={onDeny}>
              Отклонить
            </Button>
            <Button type="button" size="sm" onClick={onApprove}>
              Подтвердить
            </Button>
          </div>
        ) : (
          <p className="mt-3 text-sm text-muted-foreground">
            {approved ? "Заявка отправлена." : "Заявка не отправлена."}
          </p>
        )}
      </section>
    </Appear>
  );
}
