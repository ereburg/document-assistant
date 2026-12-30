import { CloseIcon } from "@/shared/ui/icons";
import { Dialog, DialogSurface } from "@/shared/ui/dialog";
import { useId, useState } from "react";
import { createPortal } from "react-dom";
import { useRender } from "@base-ui/react/use-render";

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
  const [open, setOpen] = useState(initial);
  const titleId = useId();
  const control = useRender({
    defaultTagName: "button",
    render: trigger,
    props: {
      disabled: !ready,
      "aria-haspopup": "dialog",
      "aria-expanded": open,
      onClick: (event: React.MouseEvent<HTMLElement>) => {
        // WebKit can leave the page body focused after a pointer click. Give
        // the dialog a real return target just as keyboard activation does.
        event.currentTarget.focus({ preventScroll: true });
        setOpen(true);
      },
    },
  });
  const close = () => setOpen(false);
  return (
    <>
      {control}
      {ready &&
        open &&
        createPortal(
          source ? (
            <DialogSurface
              open
              placement="custom"
              className="entry-dialog"
              data-source="true"
              aria-labelledby={titleId}
              onRequestClose={close}
            >
              <div className="entry-head">
                <h2 id={titleId}>{title}</h2>
                <Button type="button" size="icon-lg" variant="ghost" aria-label="Закрыть" onClick={close}>
                  <CloseIcon />
                </Button>
              </div>
              {children}
            </DialogSurface>
          ) : (
            <Dialog open className="entry-dialog" title={title} onRequestClose={close}>
              {children}
            </Dialog>
          ),
          document.body,
        )}
    </>
  );
}
