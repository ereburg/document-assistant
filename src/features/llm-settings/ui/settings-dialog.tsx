"use client";

import { Settings } from "lucide-react";
import { useState } from "react";
import { isClientReady, type LlmSettings, type ServerProviderId } from "@/entities/llm-provider/model/settings";
import { readLlmSettings, saveLlmSettings } from "@/entities/llm-provider/model/settings-store";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { testProvider } from "../api/test-provider";

const editors: Array<{ id: ServerProviderId; label: string }> = [
  { id: "demo", label: "Демо" },
  { id: "ollama", label: "Ollama" },
  { id: "openai-compatible", label: "OpenAI-compatible" },
  { id: "yandex", label: "YandexGPT" },
  { id: "gigachat", label: "GigaChat" },
];

type Draft = {
  ollamaBase: string;
  ollamaModel: string;
  openaiBase: string;
  openaiKey: string;
  openaiModel: string;
  yandexKey: string;
  yandexFolder: string;
  yandexModel: string;
  gigachatKey: string;
  gigachatModel: string;
};

function draftFrom(settings: LlmSettings): Draft {
  return {
    ollamaBase: settings.ollama?.baseURL ?? "http://localhost:11434/v1",
    ollamaModel: settings.ollama?.model ?? "",
    openaiBase: settings.openaiCompatible?.baseURL ?? "",
    openaiKey: settings.openaiCompatible?.apiKey ?? "",
    openaiModel: settings.openaiCompatible?.model ?? "",
    yandexKey: settings.yandex?.apiKey ?? "",
    yandexFolder: settings.yandex?.folderId ?? "",
    yandexModel: settings.yandex?.model ?? "",
    gigachatKey: settings.gigachat?.authKey ?? "",
    gigachatModel: settings.gigachat?.model ?? "",
  };
}

function settingsFrom(draft: Draft): LlmSettings {
  const settings: LlmSettings = {};
  if (draft.ollamaBase.trim() && draft.ollamaModel.trim()) {
    settings.ollama = { baseURL: draft.ollamaBase.trim(), model: draft.ollamaModel.trim() };
  }
  if (draft.openaiBase.trim() && draft.openaiKey.trim() && draft.openaiModel.trim()) {
    settings.openaiCompatible = { baseURL: draft.openaiBase.trim(), apiKey: draft.openaiKey.trim(), model: draft.openaiModel.trim() };
  }
  if (draft.yandexKey.trim() && draft.yandexFolder.trim() && draft.yandexModel.trim()) {
    settings.yandex = { apiKey: draft.yandexKey.trim(), folderId: draft.yandexFolder.trim(), model: draft.yandexModel.trim() };
  }
  if (draft.gigachatKey.trim() && draft.gigachatModel.trim()) {
    settings.gigachat = { authKey: draft.gigachatKey.trim(), model: draft.gigachatModel.trim() };
  }
  return settings;
}

export function LlmSettingsButton() {
  const [open, setOpen] = useState(false);
  const [provider, setProvider] = useState<ServerProviderId>("demo");
  const [draft, setDraft] = useState<Draft>(() => draftFrom({}));
  const [status, setStatus] = useState<string | null>(null);
  const [models, setModels] = useState<string[]>([]);
  const [pending, setPending] = useState(false);

  function load() {
    setDraft(draftFrom(readLlmSettings()));
    setStatus(null);
    setModels([]);
  }

  function update(patch: Partial<Draft>) {
    setDraft((current) => ({ ...current, ...patch }));
  }

  function save() {
    try {
      const settings = settingsFrom(draft);
      if (provider !== "demo" && !isClientReady(settings, provider)) {
        setStatus("Заполните все поля выбранного провайдера");
        return;
      }
      saveLlmSettings(settings);
      setStatus("Сохранено в браузере. На сервер ключи не записываются.");
    } catch {
      setStatus("Проверьте поля подключения");
    }
  }

  async function check() {
    if (provider === "demo") {
      setStatus("Демо не требует ключа");
      setModels([]);
      return;
    }
    const settings = settingsFrom(draft);
    if (!isClientReady(settings, provider)) {
      setStatus(provider === "ollama" ? "Укажите адрес и модель" : "Укажите ключ и модель");
      return;
    }
    setPending(true);
    setModels([]);
    const section: LlmSettings =
      provider === "ollama"
        ? { ollama: settings.ollama }
        : provider === "openai-compatible"
          ? { openaiCompatible: settings.openaiCompatible }
          : provider === "yandex"
            ? { yandex: settings.yandex }
            : { gigachat: settings.gigachat };
    try {
      const result = await testProvider(provider, section);
      setStatus(result.message);
      setModels(result.models ?? []);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Не удалось проверить подключение");
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) load();
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" variant="ghost" size="icon" aria-label="Настройки моделей">
          <Settings />
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Модели</DialogTitle>
          <DialogDescription>Ключи хранятся только в этом браузере и уходят на сервер вместе с вопросом. В базу и логи они не пишутся.</DialogDescription>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          Демо отвечает без ключей. На опубликованном демо адрес localhost — это сервер приложения, а не ваш компьютер. Своя Ollama на localhost работает, только когда приложение запущено локально.
        </p>
        <div className="flex flex-wrap gap-1" role="tablist" aria-label="Провайдер">
          {editors.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={provider === item.id}
              className={`rounded-full px-3 py-1 text-sm ${provider === item.id ? "bg-secondary text-foreground" : "text-muted-foreground hover:bg-accent"}`}
              onClick={() => {
                setProvider(item.id);
                setStatus(null);
                setModels([]);
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="flex flex-col gap-3">
          {provider === "demo" ? <p className="text-sm text-muted-foreground">Демо отвечает по найденным фрагментам и не просит ключ. Выберите «Демо» в списке моделей.</p> : null}
          {provider === "ollama" ? (
            <>
              <Field label="Адрес" value={draft.ollamaBase} placeholder="http://localhost:11434/v1" onChange={(value) => update({ ollamaBase: value })} />
              <Field label="Модель" value={draft.ollamaModel} placeholder="qwen2.5:7b" onChange={(value) => update({ ollamaModel: value })} />
            </>
          ) : null}
          {provider === "openai-compatible" ? (
            <>
              <Field label="Адрес" value={draft.openaiBase} placeholder="https://openrouter.ai/api/v1" onChange={(value) => update({ openaiBase: value })} />
              <Field label="Ключ" value={draft.openaiKey} secret onChange={(value) => update({ openaiKey: value })} />
              <Field label="Модель" value={draft.openaiModel} placeholder="openai/gpt-4o-mini" onChange={(value) => update({ openaiModel: value })} />
            </>
          ) : null}
          {provider === "yandex" ? (
            <>
              <Field label="Ключ" value={draft.yandexKey} secret onChange={(value) => update({ yandexKey: value })} />
              <Field label="Каталог" value={draft.yandexFolder} onChange={(value) => update({ yandexFolder: value })} />
              <Field label="Модель" value={draft.yandexModel} placeholder="yandexgpt/latest" onChange={(value) => update({ yandexModel: value })} />
            </>
          ) : null}
          {provider === "gigachat" ? (
            <>
              <Field label="Ключ авторизации" value={draft.gigachatKey} secret onChange={(value) => update({ gigachatKey: value })} />
              <Field label="Модель" value={draft.gigachatModel} placeholder="GigaChat" onChange={(value) => update({ gigachatModel: value })} />
            </>
          ) : null}
        </div>
        {models.length > 0 ? (
          <div className="flex flex-wrap gap-1">
            {models.map((model) => (
              <button key={model} type="button" className="rounded-full border border-border px-2 py-1 text-xs" onClick={() => update({ ollamaModel: model })}>
                {model}
              </button>
            ))}
          </div>
        ) : null}
        {status ? <p className="text-sm">{status}</p> : null}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" disabled={pending} onClick={() => void check()}>
            {pending ? "Проверяю…" : "Проверить подключение"}
          </Button>
          <Button type="button" onClick={save}>
            Сохранить
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  secret = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  secret?: boolean;
}) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      {label}
      <Input type={secret ? "password" : "text"} value={value} placeholder={placeholder} autoComplete="off" onChange={(event) => onChange(event.target.value)} />
    </label>
  );
}
