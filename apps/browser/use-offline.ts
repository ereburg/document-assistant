import { useEffect, useEffectEvent, useState } from "react";

export const ready = "Готово к работе без сети";
export const idle = "Подготовить офлайн-режим";
export const loading = "Загрузка ресурсов…";
export const failed = "Не удалось сохранить ресурсы";
export const noSpace = "Недостаточно места для офлайн-режима";
const incomplete = "Офлайн-ресурсы неполны";
export const unavailable = "Автономный режим недоступен";

export type Transfer = { loaded: number; total: number; started: number; updated: number };

export function offlineTone(status: string, transfer?: Transfer) {
  if (transfer || status === loading) return "loading";
  if (status === ready) return "success";
  return status === idle ? "info" : "error";
}

function verify(controller: ServiceWorker, repair: boolean, report: (progress: Transfer) => void) {
  return new Promise<{ ok: boolean; version: string; bytes?: number; quota?: boolean; missing?: string[] }>(
    (resolve, reject) => {
      const channel = new MessageChannel();
      function timeout() {
        channel.port1.close();
        reject(Error("Offline check timed out"));
      }
      let timer = setTimeout(timeout, 90000);
      channel.port1.onmessage = ({ data }) => {
        clearTimeout(timer);
        if (data.progress) {
          report(data.progress);
          timer = setTimeout(timeout, 90000);
          return;
        }
        channel.port1.close();
        resolve(data);
      };
      controller.postMessage(repair ? "repair" : "verify", [channel.port2]);
    },
  );
}

export function useOffline(onReady: () => void) {
  const notifyReady = useEffectEvent(onReady);
  const [status, setStatus] = useState(() => {
    if (!("serviceWorker" in navigator)) return unavailable;
    return navigator.serviceWorker.controller ? loading : idle;
  });
  const [transfer, setTransfer] = useState<Transfer>();
  const [installation, setInstallation] = useState<Transfer>();
  const [missing, setMissing] = useState<string[]>([]);
  const [resourceBytes, setResourceBytes] = useState(0);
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
        const result = await verify(sw.controller, repair, (progress) => {
          if (signal.aborted) return;
          setStatus(loading);
          setTransfer(progress);
        });
        if (signal.aborted) return;
        setMissing(result.missing ?? []);
        setVersion(result.version);
        setResourceBytes(result.bytes ?? 0);
        setStatus(result.ok ? ready : result.quota ? noSpace : incomplete);
        if (result.ok) notifyReady();
      } catch {
        if (!signal.aborted) setStatus(incomplete);
      } finally {
        if (!signal.aborted) setTransfer(undefined);
        checking = false;
        if (pendingRepair) {
          pendingRepair = false;
          void check(true);
        }
      }
    }
    const watched = new Set<ServiceWorker>();
    function watch(reg: ServiceWorkerRegistration) {
      const worker = reg.installing;
      if (!worker || watched.has(worker)) return;
      watched.add(worker);
      const channel = new MessageChannel();
      let failure = failed;
      channel.port1.onmessage = ({ data }) => {
        if (data.quota) failure = noSpace;
        else if (worker.state === "installing") setInstallation(data);
      };
      signal.addEventListener("abort", () => channel.port1.close());
      worker.postMessage("subscribe", [channel.port2]);
      const changed = () => {
        if (worker.state !== "installing") {
          channel.port1.close();
          setInstallation(undefined);
        }
        if (worker.state === "redundant") {
          if (sw.controller) setUpdate("Обновление не загрузилось. Текущая версия сохранена.");
          else setStatus(failure);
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
        if (!sw.controller) setStatus(loading);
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
    // Installing the worker downloads the PDF engine and both language packs.
    if (sw.controller || attempt > 0) void connect();
    window.addEventListener(
      "online",
      () => {
        if (sw.controller) void check(true);
        else if (attempt > 0) void connect();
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
    transfer: transfer ?? installation,
    missing,
    resourceBytes,
    version,
    update,
    retry:
      status === unavailable || status === loading || installation
        ? undefined
        : () => {
            setStatus(loading);
            setUpdate("");
            retry((n) => n + 1);
          },
  };
}
