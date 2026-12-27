import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Button } from "@/shared/ui/button";
import { QuotaChip, QuotaBody } from "@/widgets/conversation/ui/quota";
import { Tour } from "@/widgets/conversation/ui/tour";
import { ProviderPicker } from "@/widgets/conversation/ui/provider-picker";
import type { Quota, Limit } from "@/widgets/conversation/model/quota";

export default { title: "Сценарии/Квоты и знакомство" } satisfies Meta;
type Story = StoryObj;
function sample(remaining = 3): Quota {
  return {
    remaining,
    limit: 5,
    used: 5 - remaining,
    pending: 0,
    resetsAt: new Date(Date.now() + 30240000).toISOString(),
    platform: "available",
  };
}
function State({ reason }: { reason?: Limit }) {
  const [demo, set] = useState(false);
  const [open, show] = useState(true);
  if (!open || demo)
    return (
      <Button
        onClick={() => {
          show(true);
          set(false);
        }}
      >
        {demo ? "Режим «Демо» · вернуться" : "Открыть снова"}
      </Button>
    );
  return (
    <div className="quota-panel max-w-full!">
      <QuotaBody
        quota={sample(reason === "personal" ? 0 : 3)}
        reason={reason}
        onClose={() => show(false)}
        onDemo={() => set(true)}
      />
    </div>
  );
}
function Meter() {
  const [n, set] = useState(5);
  return (
    <div className="flex flex-wrap gap-3">
      <QuotaChip quota={sample(n)} onDemo={() => set(5)} />
      <Button onClick={() => set(n ? n - 1 : 5)}>{n ? "Списать вопрос" : "Сбросить"}</Button>
    </div>
  );
}
function Walk() {
  const [step, go] = useState(-1);
  return (
    <>
      <Button onClick={() => go(0)}>Показать знакомство</Button>
      <div className="ask-box my-8 flex flex-wrap items-center gap-2 p-4">
        <Button variant="ghost" aria-label="Выбрать документы">
          Документы
        </Button>
        <ProviderPicker
          data={{
            quota: sample(),
            providers: [
              { id: "demo", label: "Демо", configured: true, supportsTools: false, supportsUsage: true },
            ],
          }}
        />
      </div>
      <button className="quote-card">Источник · Памятка пациента · стр. 2</button>
      <Tour step={step} go={go} close={() => go(-1)} cloud />
    </>
  );
}
export const QuotaMeter: Story = { name: "Счётчик от пяти до нуля", render: () => <Meter /> };
export const DailyQuota: Story = { name: "Остаток и сброс", render: () => <State /> };
export const PersonalLimit: Story = {
  name: "Личная квота исчерпана",
  render: () => <State reason="personal" />,
};
export const SharedLimit: Story = { name: "Общий лимит", render: () => <State reason="daily" /> };
export const ProviderDown: Story = { name: "Временный сбой", render: () => <State reason="offline" /> };
export const Onboarding: Story = { name: "Знакомство и три шага", render: () => <Walk /> };
