"use client";
import { Tabs } from "@/shared/ui/states";
import type { LibrarySpace } from "./model/library-space";
export type { LibrarySpace } from "./model/library-space";

export function LibrarySwitch({
  space,
  change,
  panelId,
  disabled = false,
}: {
  space: LibrarySpace;
  change: (next: LibrarySpace) => void;
  panelId?: string;
  disabled?: boolean;
}) {
  return (
    <Tabs<LibrarySpace>
      equal
      panelId={panelId}
      label="Раздел библиотеки"
      value={space}
      onChange={change}
      items={[
        { value: "personal", label: "Мои документы", disabled: disabled && space !== "personal" },
        { value: "examples", label: "Примеры", disabled: disabled && space !== "examples" },
      ]}
    />
  );
}
