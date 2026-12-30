"use client";

import { ConfirmDialog } from "@/shared/ui/dialog";
import { Action, Button } from "@/shared/ui/button";
import { DoneIcon } from "@/shared/ui/icons";
import { ChevronRight, LockKeyhole } from "lucide-react";
import { createPortal } from "react-dom";
import { useLayoutEffect, useRef, useState } from "react";
import type { ByokProviderId, ByokPublicSettings } from "@/entities/llm-provider";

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
  const [confirming, confirm] = useState(false);
  const [operation, setOperation] = useState<"save" | "check" | "remove" | null>(null);
  const pending = operation !== null;
  const providerButton = useRef<HTMLButtonElement>(null);
  const focusProvider = useRef(false);
  useLayoutEffect(() => {
    if (!confirming && !pending && focusProvider.current) {
      focusProvider.current = false;
      providerButton.current?.focus();
    }
  }, [confirming, pending]);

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
    setOperation("save");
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
      setOperation(null);
    }
  }

  async function check() {
    if (apiKey.trim() || !current?.isConfigured) {
      setStatus("Сначала сохраните ключ. Проверка использует сохранённые настройки.");
      return;
    }
    setOperation("check");
    try {
      const result = await testProvider(provider);
      setStatus(result.message);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Не удалось проверить подключение");
    } finally {
      setOperation(null);
    }
  }

  async function remove() {
    setOperation("remove");
    try {
      await deleteByokSettings(provider);
      setApiKey("");
      await load();
      setStatus("Ключ удалён");
    } finally {
      setOperation(null);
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
            <Action
              ref={expanded ? providerButton : undefined}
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
                  <DoneIcon />
                  Подключён
                </em>
              ) : (
                <small>Добавить</small>
              )}
              <ChevronRight className={expanded ? "down" : ""} />
            </Action>
            {expanded && (
              <form
                className="editor"
                aria-busy={pending}
                onSubmit={(e) => {
                  e.preventDefault();
                  void save();
                }}
              >
                {row?.keyHint && <small>Сохранён ключ {row.keyHint}</small>}
                <label>
                  Новый ключ
                  <Input
                    disabled={pending}
                    type="password"
                    value={apiKey}
                    autoComplete="off"
                    onChange={(e) => setApiKey(e.target.value)}
                  />
                </label>
                <label>
                  Модель
                  <Input
                    disabled={pending}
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
                    <Input
                      disabled={pending}
                      value={folderId}
                      onChange={(e) => setFolderId(e.target.value)}
                    />
                  </label>
                )}
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    data-danger=""
                    disabled={pending || !current?.isConfigured}
                    onClick={() => confirm(true)}
                  >
                    Удалить
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    busy={operation === "check"}
                    disabled={pending}
                    onClick={() => void check()}
                  >
                    Проверить
                  </Button>
                  <Button type="submit" busy={operation === "save"} disabled={pending || !apiKey.trim()}>
                    Сохранить
                  </Button>
                </div>
                {status && <small role="status">{status}</small>}
              </form>
            )}
          </div>
        );
      })}
      {confirming &&
        createPortal(
          <ConfirmDialog
            open
            title="Удалить ключ?"
            icon={<LockKeyhole />}
            subject={editors.find((e) => e.id === provider)?.label}
            confirmLabel="Удалить"
            pendingLabel="Удаляю…"
            errorLabel="Не удалось удалить ключ. Попробуйте ещё раз."
            onRequestClose={() => confirm(false)}
            onConfirm={remove}
            onConfirmed={() => {
              focusProvider.current = true;
              confirm(false);
            }}
          >
            Чтобы снова использовать этого провайдера со своим ключом, его потребуется ввести заново.
          </ConfirmDialog>,
          document.body,
        )}
      <div className="info">
        <LockKeyhole />
        Ключ хранится в зашифрованном виде. После сохранения видна только маска.
      </div>
    </>
  );
}
