"use client";
import { ArrowRight } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { Spinner, Toolbar } from "@/shared/ui/workspace";

export type Intent = "example" | "tour" | "continue";
export function EntryActions({
  primary,
  direct,
  ready,
  pending,
  login,
}: {
  primary: boolean;
  direct: boolean;
  ready: boolean;
  pending?: Intent;
  login: (intent: Intent) => void;
}) {
  const main = (
    <Button
      className={primary ? "entry-go" : "outline w-full"}
      variant={primary ? "default" : "outline"}
      disabled={!ready || !!pending}
      busy={!!pending && pending !== "tour"}
      onClick={() => void login(direct ? "example" : "continue")}
    >
      {pending && pending !== "tour" ? (
        <>
          <Spinner aria-hidden />
          {direct ? "Открываем пример…" : "Входим…"}
        </>
      ) : primary ? (
        <>
          {direct ? "Открыть пример" : "Продолжить в демо"} <ArrowRight className="size-5" aria-hidden />
        </>
      ) : (
        "Войти в демо"
      )}
    </Button>
  );
  if (!direct) return main;
  return (
    <Toolbar label="Начало работы" className="entry-start">
      {main}
      <Button
        variant="outline"
        className="entry-help"
        disabled={!ready || !!pending}
        busy={pending === "tour"}
        onClick={() => void login("tour")}
      >
        {pending === "tour" ? "Открываем тур…" : "Как это работает"}
      </Button>
    </Toolbar>
  );
}
