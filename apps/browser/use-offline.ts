import { useEffect, useState } from "react";

export const ready = "Готово к работе без сети";
const loading = "Загрузка ресурсов…";
const failed = "Не удалось сохранить ресурсы";
const incomplete = "Офлайн-ресурсы неполны";
const unavailable = "Автономный режим недоступен";

function verify(controller: ServiceWorker, repair: boolean) {
  return new Promise<{ ok: boolean; version: string; missing?: string[] }>((resolve, reject) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => {
      channel.port1.close();
      reject(Error("Offline check timed out"));
    }, 90000);
    channel.port1.onmessage = ({ data }) => {
      clearTimeout(timer);
      channel.port1.close();
      resolve(data);
    };
    controller.postMessage(repair ? "repair" : "verify", [channel.port2]);
  });
}

export function useOffline() {
  const [status, setStatus] = useState("serviceWorker" in navigator ? loading : unavailable);
  const [missing, setMissing] = useState<string[]>([]);
  const [version, setVersion] = useState("");
  const [update, setUpdate] = useState("");
  const [attempt, retry] = useState(0);
  useEffect(() => {
    if (!("serviceWorker" in navigator)) {
      return;
    }
    const sw = navigator.serviceWorker;
    const scope = new AbortController();
    const { signal } = scope;
    let checking = false;
    let registering = false;
    let pendingRepair = false;
    async function check(repair = false) {
      if (!sw.controller || signal.aborted) return;
      if (checking) {
        pendingRepair ||= repair;
        return;
      }
      checking = true;
      try {
        const result = await verify(sw.controller, repair);
        if (signal.aborted) return;
        setMissing(result.missing ?? []);
        setVersion(result.version);
        setStatus(result.ok ? ready : incomplete);
      } catch {
        if (!signal.aborted) setStatus(incomplete);
      } finally {
        checking = false;
        if (pendingRepair) {
          pendingRepair = false;
          void check(true);
        }
      }
    }
    function watch(reg: ServiceWorkerRegistration) {
      const worker = reg.installing;
      if (!worker) return;
      const changed = () => {
        if (worker.state === "redundant") {
          if (sw.controller) setUpdate("Обновление не загрузилось. Текущая версия сохранена.");
          else setStatus(failed);
        } else if (worker.state === "installed" && sw.controller) {
          setUpdate("Обновление готово. Закройте все вкладки приложения и откройте его снова.");
        }
      };
      worker.addEventListener("statechange", changed, { signal });
      changed();
    }
    async function connect() {
      if (registering || signal.aborted) return;
      registering = true;
      try {
        const reg = await sw.register("./sw.js", { updateViaCache: "none" });
        if (signal.aborted) return;
        if (reg.waiting && sw.controller)
          setUpdate("Обновление готово. Закройте все вкладки приложения и откройте его снова.");
        reg.addEventListener("updatefound", () => watch(reg), { signal });
        watch(reg);
        if (!reg.active && !reg.installing && !reg.waiting) setStatus(failed);
      } catch {
        if (!sw.controller && !signal.aborted) setStatus(failed);
      } finally {
        registering = false;
      }
    }
    sw.addEventListener(
      "controllerchange",
      () => {
        setUpdate("");
        void check();
      },
      { signal },
    );
    if (sw.controller) void check(attempt > 0);
    void connect();
    window.addEventListener(
      "online",
      () => {
        if (sw.controller) void check(true);
        else void connect();
      },
      { signal },
    );
    document.addEventListener(
      "visibilitychange",
      () => {
        if (!document.hidden) void check();
      },
      { signal },
    );
    return () => scope.abort();
  }, [attempt]);
  return {
    status,
    missing,
    version,
    update,
    retry:
      status === unavailable || status === loading
        ? undefined
        : () => {
            setStatus(loading);
            setUpdate("");
            retry((n) => n + 1);
          },
  };
}
