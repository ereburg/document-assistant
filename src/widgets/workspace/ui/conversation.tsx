import { useEffect, useState, type ReactNode } from "react";
import { Button } from "@/shared/ui/context/button";
import { chatDetail, type Conversation } from "@/entities/chat";

const activeKey = "da-active-conversation";

export function rememberConversation(id: string | null) {
  if (id) sessionStorage.setItem(activeKey, id);
  else sessionStorage.removeItem(activeKey);
}

export type Draft = { text: string; ids: string[] };
export type OpenChat = Conversation & { initialFile?: string; draft?: Draft };
export type SelectChat = (id: string | null, draft?: Draft) => void;
type Props = {
  children: (chat: OpenChat, select: SelectChat) => ReactNode;
};

export function ConversationLoader({ children }: Props) {
  const [selection, setSelection] = useState<{ id: string | null; draft?: Draft }>();
  const [chat, setChat] = useState<OpenChat>();
  const [failed, setFailed] = useState(false);

  function select(id: string | null, draft?: Draft) {
    setFailed(false);
    setChat(undefined);
    setSelection({ id, draft });
  }

  useEffect(() => {
    const scope = !selection && new URLSearchParams(location.search).get("document");
    const initialFile =
      scope && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(scope) ? scope : undefined;
    const id = initialFile
      ? null
      : selection
        ? selection.id
        : location.pathname.split("/")[2] || sessionStorage.getItem(activeKey);
    const controller = new AbortController();
    async function restore() {
      if (id) {
        const response = await fetch("/api/chats/" + encodeURIComponent(id), {
          signal: controller.signal,
          cache: "no-store",
        });
        if (response.ok) {
          const restored = chatDetail.parse(await response.json());
          if (controller.signal.aborted) return;
          rememberConversation(restored.id);
          setChat(restored);
          return;
        }
        if (response.status !== 404) throw new Error();
      }
      rememberConversation(null);
      setChat({ initialFile, draft: selection?.draft, id: crypto.randomUUID(), title: "", messages: [] });
    }
    void restore().catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [selection]);

  if (failed)
    return (
      <div className="m-auto p-4 text-center">
        <p role="alert" className="mb-4">
          Не удалось открыть диалог
        </p>
        <Button variant="outline" onClick={() => select(selection?.id ?? sessionStorage.getItem(activeKey))}>
          Повторить
        </Button>
        <Button variant="ghost" onClick={() => select(null)}>
          Новый чат
        </Button>
      </div>
    );
  if (!chat)
    return (
      <p role="status" className="m-auto text-muted-foreground">
        Открываю чат…
      </p>
    );
  return children(chat, select);
}
