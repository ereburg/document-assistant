import { documentList, readLibrarySpace, type LibrarySpace } from "@/entities/document";
import { Alert } from "@/shared/ui/feedback";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Button } from "@/shared/ui/button";
import { chatDetail, type Conversation } from "@/entities/chat";

const activeKey = "da-active-conversation";

export function rememberConversation(id: string | null) {
  if (id) sessionStorage.setItem(activeKey, id);
  else sessionStorage.removeItem(activeKey);
}

export type Draft = { text: string; ids: string[]; space?: LibrarySpace };
// In-memory only. Remounting the authenticated shell drops all drafts.
const DraftContext = createContext<Map<string, Draft> | null>(null);
export function WorkspaceDrafts({ children }: { children: ReactNode }) {
  const [drafts] = useState(() => new Map<string, Draft>());
  return <DraftContext.Provider value={drafts}>{children}</DraftContext.Provider>;
}
export function useDrafts() {
  const drafts = useContext(DraftContext);
  if (!drafts) throw Error("Нет рабочего пространства");
  return drafts;
}
export type OpenChat = Conversation & { initialFile?: string; initialSpace?: LibrarySpace; draft?: Draft };
export type SelectChat = (id: string | null, draft?: Draft) => void;
type Props = {
  children: (chat: OpenChat, select: SelectChat) => ReactNode;
};

export function ConversationLoader({ children }: Props) {
  const drafts = useDrafts();
  const [selection, setSelection] = useState<{ id: string | null; draft?: Draft }>();
  const [chat, setChat] = useState<OpenChat>();
  const [attempt, retry] = useState(0);
  const [failed, setFailed] = useState(false);

  function select(id: string | null, draft?: Draft) {
    if (location.pathname.startsWith("/chat/")) window.history.replaceState(null, "", "/chat");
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
          setChat({ ...restored, draft: drafts.get("chat:" + restored.id) });
          return;
        }
        if (response.status !== 404) throw new Error();
      }
      let initialSpace: LibrarySpace | undefined;
      if (initialFile) {
        const requested = new URLSearchParams(location.search).get("space");
        if (requested === "examples" || requested === "personal") initialSpace = requested;
        else {
          // Bookmarks created before collections only carried a document ID.
          const response = await fetch("/api/documents", { signal: controller.signal, cache: "no-store" });
          if (!response.ok) throw new Error();
          const files = documentList.parse(await response.json()).documents;
          const file = files.find((item) => item.id === initialFile);
          if (!file) throw new Error();
          initialSpace = file.demo ? "examples" : "personal";
        }
      }
      if (controller.signal.aborted) return;
      rememberConversation(null);
      setChat({
        initialFile,
        initialSpace,
        draft:
          selection?.draft ??
          (!selection && !initialFile && !id ? drafts.get("new:" + readLibrarySpace()) : undefined),
        id: crypto.randomUUID(),
        title: "",
        messages: [],
      });
    }
    void restore().catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [selection, drafts, attempt]);

  if (failed)
    return (
      <div className="m-auto p-4 text-center">
        <Alert tone="error" className="w-full">
          Не удалось открыть диалог
        </Alert>
        <Button
          variant="outline"
          onClick={() => {
            setFailed(false);
            retry((n) => n + 1);
          }}
        >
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
