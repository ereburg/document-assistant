"use client";

import { Dialog } from "@base-ui/react/dialog";
import { Settings } from "lucide-react";
import { useState } from "react";
import type { ByokProviderId, ByokPublicSettings } from "@/entities/llm-provider/model/types";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { deleteByokSettings, fetchByokSettings, saveByokSettings, testProvider } from "../api/test-provider";

const editors: Array<{ id: ByokProviderId; label: string }> = [
  { id: "openrouter", label: "OpenRouter" },
  { id: "openai", label: "OpenAI" },
  { id: "yandex", label: "YandexGPT" },
  { id: "gigachat", label: "GigaChat" },
];

export function LlmSettingsButton() {
  const [open, setOpen] = useState(false);
  const [provider, setProvider] = useState<ByokProviderId>("openrouter");
  const [rows, setRows] = useState<ByokPublicSettings[]>([]);
  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState("");
  const [folderId, setFolderId] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const current = rows.find((row) => row.providerId === provider);

  async function load() {
    setStatus(null);
    setApiKey("");
    try {
      const body = await fetchByokSettings();
      setRows(body.providers);
      const row = body.providers.find((item) => item.providerId === provider);
      setModel(row?.defaultModel ?? "");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Не удалось загрузить настройки");
    }
  }

  async function save() {
    if (!apiKey.trim() && !current?.isConfigured) {
      setStatus("Вставьте ключ");
      return;
    }
    if (!apiKey.trim()) {
      setStatus("Чтобы заменить ключ, вставьте новое значение. Текущий ключ на сервере не показывается.");
      return;
    }
    setPending(true);
    try {
      await saveByokSettings({
        providerId: provider,
        apiKey: apiKey.trim(),
        defaultModel: model.trim() || undefined,
        extraConfig: provider === "yandex" ? { folderId: folderId.trim() } : undefined,
      });
      setApiKey("");
      await load();
      setStatus("Ключ сохранён в зашифрованном виде. Наружу отдаётся только маска.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Не удалось сохранить ключ");
    } finally {
      setPending(false);
    }
  }

  async function check() {
    setPending(true);
    try {
      const result = await testProvider(provider, {
        apiKey: apiKey.trim() || undefined,
        defaultModel: model.trim() || undefined,
        extraConfig: provider === "yandex" && folderId.trim() ? { folderId: folderId.trim() } : undefined,
      });
      setStatus(result.message);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Не удалось проверить подключение");
    } finally {
      setPending(false);
    }
  }

  async function remove() {
    setPending(true);
    try {
      await deleteByokSettings(provider);
      setApiKey("");
      await load();
      setStatus("Ключ удалён");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Не удалось удалить ключ");
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) void load();
      }}
    >
      <Dialog.Trigger
        render={
          <Button type="button" variant="ghost" size="icon" aria-label="Настройки моделей">
            <Settings />
          </Button>
        }
      />
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/50" />
        <Dialog.Popup className="fixed top-1/2 left-1/2 z-50 grid w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-4 rounded-lg border bg-background p-6 shadow-lg outline-none sm:max-w-lg">
          <div className="flex flex-col gap-2">
            <Dialog.Title className="text-lg leading-none font-semibold">Свои ключи</Dialog.Title>
            <Dialog.Description className="text-sm text-muted-foreground">
              Ключ шифруется на сервере. В ответе видна только маска, исходное значение больше не
              возвращается.
            </Dialog.Description>
          </div>
          <div className="flex flex-wrap gap-1" role="tablist" aria-label="Провайдер">
            {editors.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={provider === item.id}
                className={`cursor-pointer rounded-full px-3 py-1 text-sm focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none ${provider === item.id ? "bg-secondary text-foreground" : "text-muted-foreground hover:bg-accent"}`}
                onClick={() => {
                  setProvider(item.id);
                  setStatus(null);
                  setApiKey("");
                  const row = rows.find((entry) => entry.providerId === item.id);
                  setModel(row?.defaultModel ?? "");
                }}
              >
                {item.label}
              </button>
            ))}
          </div>
          <p className="text-sm text-muted-foreground">
            {current?.isConfigured ? `Сохранён ключ ${current.keyHint}` : "Ключ ещё не сохранён"}
          </p>
          <label className="flex flex-col gap-1 text-sm">
            Новый ключ
            <Input
              type="password"
              value={apiKey}
              autoComplete="off"
              onChange={(event) => setApiKey(event.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Модель
            <Input
              value={model}
              placeholder="необязательно"
              onChange={(event) => setModel(event.target.value)}
            />
          </label>
          {provider === "yandex" ? (
            <label className="flex flex-col gap-1 text-sm">
              Каталог
              <Input value={folderId} onChange={(event) => setFolderId(event.target.value)} />
            </label>
          ) : null}
          {status ? <p className="text-sm">{status}</p> : null}
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={pending || !current?.isConfigured}
              onClick={() => void remove()}
            >
              Удалить
            </Button>
            <Button type="button" variant="outline" disabled={pending} onClick={() => void check()}>
              {pending ? "Проверяю…" : "Проверить"}
            </Button>
            <Button type="button" disabled={pending} onClick={() => void save()}>
              Сохранить
            </Button>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
