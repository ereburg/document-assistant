"use client";
import * as React from "react";
import { useRender } from "@base-ui/react/use-render";
import { Button as CoreButton, buttonAttributes } from "@kotsarstvo/ui/button";
import { IconButton } from "@kotsarstvo/ui/icon-button";
import "./button.css";
import { cn } from "./cn";

type CoreProps = React.ComponentProps<typeof CoreButton>;
type Variant = "default" | "outline" | "secondary" | "ghost" | "destructive" | "link";
type Size = "default" | "xs" | "sm" | "lg" | "icon" | "icon-xs" | "icon-sm" | "icon-lg";
type Props = Omit<CoreProps, "size" | "variant"> & {
  variant?: Variant | null;
  size?: Size | null;
  asChild?: boolean;
};

const sizes = {
  default: "md",
  xs: "xs",
  sm: "sm",
  lg: "lg",
  icon: "md",
  "icon-xs": "xs",
  "icon-sm": "sm",
  "icon-lg": "lg",
} as const;

// Region-specific controls (rows, inline citations, switches) keep their own layout.
export function Action(props: Omit<CoreProps, "variant" | "size">) {
  return <CoreButton {...props} variant="plain" />;
}
export function IconAction(props: Omit<React.ComponentProps<typeof IconButton>, "variant" | "size">) {
  return <IconButton {...props} variant="plain" />;
}

export function buttonVariants({ size, className }: Pick<Props, "variant" | "size" | "className"> = {}) {
  return cn(
    "whitespace-nowrap aria-invalid:border-destructive",
    size?.startsWith("icon") && "kui-icon",
    className,
  );
}

function ChildButton({ children, ref, variant, size, className, type, disabled, busy, ...rest }: CoreProps) {
  const child = React.Children.only(children) as React.ReactElement;
  const blocked = disabled || busy || rest["aria-disabled"] === true || rest["aria-disabled"] === "true";
  // A cancelled click still exposes an anchor's URL to middle-click and the context menu.
  const render =
    blocked && child.type === "a"
      ? React.cloneElement(child as React.ReactElement<React.ComponentProps<"a">>, {
          href: undefined,
          role: "link",
          tabIndex: 0,
        })
      : child;
  return useRender({
    defaultTagName: "button",
    render,
    ref,
    props: {
      ...buttonAttributes({ variant, size, className }),
      ...rest,
      ...(child.type === "button" ? { type: type ?? "button", disabled: blocked } : {}),
      ...(busy ? { "aria-busy": true } : {}),
      ...(blocked
        ? {
            "aria-disabled": true,
            onClickCapture: (event: React.MouseEvent) => {
              event.preventDefault();
              event.stopPropagation();
            },
          }
        : {}),
    },
  });
}

export function Button({ className, variant, size, asChild, ...rest }: Props) {
  const kind = variant ?? "default";
  const density = size ?? "default";
  const icon = density.startsWith("icon");
  const props = {
    "data-slot": "button",
    "data-variant": kind,
    "data-size": density,
    ...rest,
    variant: kind === "default" ? ("primary" as const) : kind,
    size: sizes[density],
    className: buttonVariants({ size: density, className }),
  };
  if (asChild) return <ChildButton {...props} />;
  if (icon && rest["aria-label"]) {
    return (
      <IconButton {...props} label={rest["aria-label"]} className={buttonVariants({ className })}>
        {rest.children}
      </IconButton>
    );
  }
  return <CoreButton {...props} />;
}
