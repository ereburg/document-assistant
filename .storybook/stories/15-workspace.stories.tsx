import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { Files, History, PanelLeft, Plus, Search, Settings, ChartNoAxesColumn, Menu, X } from "lucide-react";
import { Header, Sidebar, Navigation, HistoryItem, StepCount, Toolbar } from "@/shared/ui/workspace";
import { Button, IconAction } from "@/shared/ui/button";
import { DialogSurface } from "@/shared/ui/dialog";
import { Tooltip } from "@/shared/ui/feedback";
import { Mark } from "@/shared/ui/context/brand";
import { Coach } from "../../apps/browser/controls";
import "../../apps/browser/workspace.css";
export default { title: "Сценарии/Навигация" } satisfies Meta;
function Panel({ local, dark, mobile = false }: { local: boolean; dark: boolean; mobile?: boolean }) {
  const [active, choose] = useState("Документы"),
    [rail, collapse] = useState(false),
    [open, show] = useState(false);
  const title = local ? "Web" : "Server";
  function go(name: string) {
    choose(name);
    show(false);
  }
  function action(name: string, icon: React.ReactNode) {
    const button = (
      <Button
        variant="ghost"
        aria-label={name}
        onClick={() => go(name)}
        aria-current={active === name ? "page" : undefined}
      >
        {icon}
        {!rail && name}
      </Button>
    );
    return rail ? <Tooltip describe={false} text={name} trigger={button} /> : button;
  }
  const side = (
    <Sidebar
      aria-label={title}
      mode={mobile ? "drawer" : rail ? "rail" : "full"}
      brand={
        <span>
          <Mark />
          {!rail && "Контекст"}
        </span>
      }
      toggle={
        <Button
          size="icon"
          aria-expanded={!rail}
          aria-label={mobile ? "Закрыть меню" : rail ? "Развернуть" : "Свернуть"}
          variant="ghost"
          onClick={() => (mobile ? show(false) : collapse(!rail))}
        >
          {mobile ? <X /> : <PanelLeft />}
        </Button>
      }
      navigation={
        <Navigation label={"Разделы " + title}>
          {action("Новый диалог", <Plus />)}
          {!local && action("Поиск", <Search />)}
          {action("Документы", <Files />)}
          {!local && action("Расходы", <ChartNoAxesColumn />)}
        </Navigation>
      }
      footer={action(local ? "Настройки" : "Профиль", <Settings />)}
    >
      <HistoryItem current={active === "История"}>
        <Button variant="ghost" onClick={() => go("История")}>
          Подготовка к приёму в клинике
        </Button>
      </HistoryItem>
    </Sidebar>
  );
  return (
    <div className={`catalog-workspace ${local ? "web frame" : ""} ${dark ? "dark" : ""}`}>
      <Header as="div">
        {mobile && (
          <Button
            variant="ghost"
            size="icon"
            aria-haspopup="dialog"
            aria-expanded={open}
            aria-label="Меню"
            onClick={() => show(true)}
          >
            <Menu />
          </Button>
        )}
        <strong>
          {title} · {active}
        </strong>
      </Header>
      {mobile ? (
        <DialogSurface
          className="workspace-drawer"
          placement="custom"
          open={open}
          aria-label="Меню"
          onRequestClose={() => show(false)}
        >
          {side}
        </DialogSurface>
      ) : (
        side
      )}
    </div>
  );
}
export const WorkspaceParity: StoryObj = {
  name: "Панель Web и Server",
  render: (_, context) => (
    <div className="catalog-grid">
      {[true, false].map((local) => (
        <Panel key={String(local)} local={local} dark={context.globals.theme === "dark"} />
      ))}
    </div>
  ),
};
export const MobileNavigation: StoryObj = {
  name: "Меню на телефоне",
  render: (_, context) => <Panel mobile local={false} dark={context.globals.theme === "dark"} />,
};
function Walkthrough({ dark }: { dark: boolean }) {
  const [step, go] = useState(0);
  return (
    <div className={`catalog-workspace web frame ${dark ? "dark" : ""}`}>
      <Toolbar label="Демонстрация">
        <StepCount index={Math.max(0, step - 1)} total={3} />
        <IconAction label="Повторить знакомство" className="icon" onClick={() => go(1)}>
          <History />
        </IconAction>
      </Toolbar>
      <div className="actions">
        <Button onClick={() => go(1)}>Как это работает</Button>
      </div>
      <form onSubmit={(e) => e.preventDefault()}>
        <span>Где получить результаты?</span>
      </form>
      <div className="quote">Кабинет 214 на втором этаже.</div>
      {step > 0 && <Coach step={step} close={() => go(0)} next={() => go(step === 3 ? 0 : step + 1)} />}
    </div>
  );
}
export const WebGuide: StoryObj = {
  name: "Подсказки тура Web",
  render: (_, context) => <Walkthrough dark={context.globals.theme === "dark"} />,
};
