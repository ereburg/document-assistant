"use client";

import { Check, ChevronRight, LockKeyhole } from "lucide-react";
import { useState } from "react";
import type { ByokProviderId, ByokPublicSettings } from "@/entities/llm-provider";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { deleteByokSettings, fetchByokSettings, saveByokSettings, testProvider } from "../api/test-provider";

const editors: Array<{ id: ByokProviderId; label: string }> = [
  { id: "openrouter", label: "OpenRouter" },
  { id: "openai", label: "OpenAI" },
  { id: "yandex", label: "YandexGPT" },
  { id: "gigachat", label: "GigaChat" },
];

export function LlmSettingsButton({ initial = [] }: { initial?: ByokPublicSettings[] }) {
  const [open, setOpen] = useState(true);
  const [provider, setProvider] = useState<ByokProviderId>("openrouter");
  const [rows, setRows] = useState<ByokPublicSettings[]>(initial);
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
    <>
      <p>Подключите модель со своим ключом. Расходы учитывает выбранный провайдер.</p>
      {editors.map((item) => {
        const row = rows.find((r) => r.providerId === item.id);
        const expanded = item.id === provider && open;
        return (
          <div key={item.id} className="provider">
            <button
              className="row"
              aria-expanded={expanded}
              disabled={pending}
              onClick={() => {
                setOpen(!expanded);
                setProvider(item.id);
                setApiKey("");
                setFolderId("");
                setStatus(null);
                setModel(row?.defaultModel ?? "");
              }}
            >
              <span>{item.label}</span>
              {row?.isConfigured ? (
                <em>
                  <Check />
                  Подключён
                </em>
              ) : (
                <small>Добавить</small>
              )}
              <ChevronRight className={expanded ? "down" : ""} />
            </button>
            {expanded && (
              <form
                className="editor"
                onSubmit={(e) => {
                  e.preventDefault();
                  void save();
                }}
              >
                {row?.keyHint && <small>Сохранён ключ {row.keyHint}</small>}
                <label>
                  Новый ключ
                  <Input
                    type="password"
                    value={apiKey}
                    autoComplete="off"
                    onChange={(e) => setApiKey(e.target.value)}
                  />
                </label>
                <label>
                  Модель
                  <Input
                    value={model}
                    placeholder={
                      provider === "openrouter" ? "Автоматически · только бесплатные" : "По умолчанию"
                    }
                    onChange={(e) => setModel(e.target.value)}
                  />
                </label>
                {provider === "yandex" && (
                  <label>
                    Каталог
                    <Input value={folderId} onChange={(e) => setFolderId(e.target.value)} />
                  </label>
                )}
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    disabled={pending || !current?.isConfigured}
                    onClick={() => void remove()}
                  >
                    Удалить
                  </Button>
                  <Button type="button" disabled={pending} onClick={() => void check()}>
                    Проверить
                  </Button>
                  <Button type="submit" disabled={pending || !apiKey.trim()}>
                    Сохранить
                  </Button>
                </div>
                {status && <small role="status">{status}</small>}
              </form>
            )}
          </div>
        );
      })}
      <div className="info">
        <LockKeyhole />
        Ключ хранится в зашифрованном виде. После сохранения видна только маска.
      </div>
    </>
  );
}
