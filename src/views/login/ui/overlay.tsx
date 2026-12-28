import { Dialog } from "@base-ui/react/dialog";
import { X } from "lucide-react";
import type { ReactElement, ReactNode } from "react";
import { Button } from "@/shared/ui/button";
import { useHydrated } from "@/shared/lib/use-hydrated";

export function Overlay({
  trigger,
  title,
  children,
  source = false,
  initial = false,
}: {
  trigger: ReactElement;
  title: string;
  children: ReactNode;
  source?: boolean;
  initial?: boolean;
}) {
  const ready = useHydrated();
  return (
    <Dialog.Root defaultOpen={initial}>
      <Dialog.Trigger render={trigger} disabled={!ready} />
      <Dialog.Portal>
        <Dialog.Backdrop className="entry-shade" />
        <Dialog.Popup className="entry-dialog" data-source={source}>
          <div className="entry-head">
            <Dialog.Title>{title}</Dialog.Title>
            <Dialog.Close
              render={
                <Button type="button" size="icon-lg" variant="ghost" aria-label="Закрыть">
                  <X />
                </Button>
              }
            />
          </div>
          {children}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
