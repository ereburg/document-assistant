"use client";

import { useEffect, useRef, useState } from "react";
import { useWorkspaceOwner } from "@/entities/session";
import { createPortal } from "react-dom";
import { authClient } from "@/shared/api/auth-client";
import { ExitPrompt, exitError, type Destination } from "./ui";
export { DemoPanel } from "./ui";

// Never post drafts or session credentials. Each workspace listens only for
// the end of its own session, including while its tab is in the background.
const channel = "context-session-end";
// BroadcastChannel skips the sending port, not every port in the same tab.
// Share the listener's port so the initiator keeps its own destination.
let sessionPort: BroadcastChannel | undefined;
function notifyOtherTabs(owner: string) {
  if (sessionPort) {
    sessionPort.postMessage(owner);
  } else {
    try {
      localStorage.setItem(channel, owner);
      localStorage.removeItem(channel);
    } catch {
      // Some private browsing contexts disable shared storage.
    }
  }
}

export function useWorkspaceEnd() {
  const owner = useWorkspaceOwner();
  const [ended, setEnded] = useState(false);
  useEffect(() => {
    if (!owner) return;
    function end() {
      setEnded(true);
      leaveWorkspace("/login?ended=1");
    }
    if ("BroadcastChannel" in window) {
      sessionPort = new BroadcastChannel(channel);
      sessionPort.onmessage = (event) => {
        if (event.data === owner) end();
      };
    }
    function storage(event: StorageEvent) {
      if (event.key === channel && event.newValue === owner) end();
    }
    function restored(event: PageTransitionEvent) {
      // A frozen page can miss the signal. Re-enter through the session gate.
      if (event.persisted) location.reload();
    }
    window.addEventListener("pageshow", restored);
    window.addEventListener("storage", storage);
    return () => {
      sessionPort?.close();
      sessionPort = undefined;
      window.removeEventListener("pageshow", restored);
      window.removeEventListener("storage", storage);
    };
  }, [owner]);
  return ended;
}

export function leaveWorkspace(url: string) {
  try {
    sessionStorage.removeItem("da-active-conversation");
    sessionStorage.removeItem("da-first-example");
    sessionStorage.removeItem("da-library-space");
  } catch {
    // Storage can be disabled independently of session cookies.
  }
  location.replace(url);
}

async function endSession(): Promise<"closed" | "active" | "unknown"> {
  try {
    const result = await authClient.signOut({ fetchOptions: { signal: AbortSignal.timeout(12000) } });
    if (!result.error && result.data?.success) return "closed";
  } catch {
    // A lost response doesn't tell us whether the server removed the session.
  }
  try {
    const result = await authClient.getSession({
      fetchOptions: { cache: "no-store", signal: AbortSignal.timeout(6000) },
    });
    if (result.error) return "unknown";
    return result.data === null ? "closed" : "active";
  } catch {
    return "unknown";
  }
}

export function useSessionExit() {
  const owner = useWorkspaceOwner();
  const [destination, prompt] = useState<Destination | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pending = useRef(false);
  async function submit() {
    if (pending.current) return false;
    pending.current = true;
    setBusy(true);
    setError(null);
    const state = await endSession();
    if (state === "closed" && owner) notifyOtherTabs(owner);
    if (state !== "closed") {
      pending.current = false;
      setBusy(false);
      setError(state === "active" ? "Выйти не удалось. Сессия всё ещё активна." : exitError);
    }
    return state === "closed";
  }
  return {
    busy,
    error,
    prompt,
    async logout() {
      if (await submit()) leaveWorkspace("/login");
    },
    confirmation:
      destination &&
      createPortal(
        <ExitPrompt
          destination={destination}
          error={error}
          cancel={() => prompt(null)}
          confirm={submit}
          done={() => leaveWorkspace(destination === "account" ? "/login?account=1" : "/login")}
        />,
        document.body,
      ),
  };
}
