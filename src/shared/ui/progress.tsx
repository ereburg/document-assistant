"use client";
import type { ComponentProps } from "react";
import { Progress as Primitive } from "@base-ui/react/progress";
import { cn } from "@/shared/lib/cn";

export function Progress({ className, value, ...props }: ComponentProps<"div"> & { value: number | null }) {
  return (
    <Primitive.Root
      data-slot="progress"
      value={value}
      className={cn("relative h-2 w-full overflow-hidden rounded-full bg-primary/20", className)}
      {...props}
    >
      <Primitive.Track className="h-full">
        <Primitive.Indicator
          data-slot="progress-indicator"
          className="bg-primary motion-safe:transition-[width]"
        />
      </Primitive.Track>
    </Primitive.Root>
  );
}
