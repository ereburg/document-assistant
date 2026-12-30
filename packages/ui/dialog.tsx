"use client";
import { Fragment } from "react";
import "./button.css";
import "@kotsarstvo/ui/dialog.css";
import "./dialog.css";

export { Dialog, DialogSurface, ConfirmDialog, type ConfirmDialogProps } from "@kotsarstvo/ui/dialog";
export { Sheet } from "@kotsarstvo/ui/sheet";

// Let long filenames wrap at separators without inserting characters into copied text.
export function FileName({ name }: { name: string }) {
  return (
    <strong>
      {name.split("_").map((part, i) => (
        <Fragment key={i}>
          {i > 0 && (
            <>
              _<wbr />
            </>
          )}
          {part}
        </Fragment>
      ))}
    </strong>
  );
}
