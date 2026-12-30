import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/ui/context/select";
import { setProviderId, useProviderId } from "@/features/select-model";
import { type Profiles, isCloud } from "../model/quota";
import { usePersonalKeys } from "@/entities/session";
import { QuotaChip } from "./quota";

const info: Record<string, [string, string]> = {
  auto: ["Авто", "Подобрать доступную модель"],
  "assistant-default": ["Умный", "Универсальный режим для вопросов"],
  "assistant-fast": ["Быстрый", "Короткие вопросы"],
  "assistant-deep": ["Большой контекст", "Сравнение длинных документов"],
  demo: ["Демо", "Поиск по тексту без внешнего ИИ"],
};
export function ProviderPicker({ data }: { data?: Profiles }) {
  const personalKeys = usePersonalKeys();
  const provider = useProviderId();

  const options = [
    { id: "auto", label: "Авто", configured: true },
    ...(data?.providers ?? []).filter((p) => p.configured),
  ];
  const q = data?.quota;
  const show = q && q.platform !== "unconfigured" && isCloud(provider);
  return (
    <>
      {show && <QuotaChip quota={q} onDemo={() => setProviderId("demo")} />}
      <Select
        value={provider}
        items={Object.fromEntries(options.map((p) => [p.id, info[p.id]?.[0] ?? p.label]))}
        onValueChange={(value) => {
          if (value === "connect-key") location.assign("/profile?keys=1");
          else if (value) setProviderId(value);
        }}
      >
        <SelectTrigger
          embedded
          aria-label="Провайдер"
          className="max-w-24 min-w-0 border-0 shadow-none sm:max-w-36"
        >
          <SelectValue data-slot="select-value" placeholder="Авто" />
        </SelectTrigger>
        <SelectContent modes>
          <SelectGroup>
            {options.map((p) => (
              <SelectItem
                key={p.id}
                value={p.id}
                disabled={!p.configured}
                aria-label={info[p.id]?.[0] ?? p.label}
              >
                <span className="mode-option">
                  {info[p.id]?.[0] ?? p.label}
                  <small>
                    {p.id === "auto" && q?.platform === "unconfigured"
                      ? "Локальный поиск по документам"
                      : (info[p.id]?.[1] ?? (p.id.startsWith("byok:") ? "Личный ключ" : "Локальная модель"))}
                  </small>
                </span>
              </SelectItem>
            ))}
            {personalKeys && (
              <SelectItem value="connect-key" aria-label="Подключить свой ключ">
                <span className="quota-link">Подключить свой ключ →</span>
              </SelectItem>
            )}
          </SelectGroup>
        </SelectContent>
      </Select>
    </>
  );
}
