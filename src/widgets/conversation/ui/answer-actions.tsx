import { useEffect, useState } from "react";
import { Check, Copy, ThumbsDown, ThumbsUp } from "lucide-react";
import { Button } from "@/shared/ui/context/button";

export function AnswerActions({ id, text }: { id: string; text: string }) {
  const [copied, setCopied] = useState<boolean>();
  const [rating, setRating] = useState<string | null>(null);
  const key = "context-rating:" + id;
  useEffect(() => {
    if (copied == null) return;
    const timeout = setTimeout(() => setCopied(undefined), 2200);
    return () => clearTimeout(timeout);
  }, [copied]);
  useEffect(() => {
    const restore = () => setRating(sessionStorage.getItem(key));
    restore();
  }, [key]);
  return (
    <div className="flex items-center gap-0.5 text-muted-foreground">
      <Button
        size="icon-sm"
        variant="ghost"
        title="Скопировать ответ"
        aria-label="Скопировать ответ"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text);
            setCopied(true);
          } catch {
            setCopied(false);
          }
        }}
      >
        {copied ? <Check className="text-primary" /> : <Copy />}
      </Button>
      {(
        [
          ["up", "Полезно", ThumbsUp],
          ["down", "Не помогло", ThumbsDown],
        ] as const
      ).map(([value, label, Icon]) => (
        <Button
          key={value}
          size="icon-sm"
          variant="ghost"
          aria-label={label}
          title={label + " · оценка в этой вкладке"}
          aria-pressed={rating === value}
          onClick={() => {
            if (rating === value) sessionStorage.removeItem(key);
            else sessionStorage.setItem(key, value);
            setRating(sessionStorage.getItem(key));
          }}
        >
          <Icon />
        </Button>
      ))}
      <span role="status">
        {copied === true ? "Скопировано" : copied === false ? "Не удалось скопировать" : ""}
      </span>
    </div>
  );
}
