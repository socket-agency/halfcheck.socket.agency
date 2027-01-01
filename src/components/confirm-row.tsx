"use client";

import { useLayoutEffect, useRef } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface Props {
  question: string;
  label?: string;
  confirmLabel: string;
  keepLabel?: string;
  busy?: boolean;
  size?: "xs" | "sm";
  className?: string;
  questionClassName?: string;
  onConfirm: () => void;
  onKeep: () => void;
}

export const DIMMED_WHILE_BUSY = "aria-disabled:pointer-events-none aria-disabled:opacity-50";

const ANSWER_CLASSES = cn("pointer-coarse:h-11", DIMMED_WHILE_BUSY);

export function ConfirmRow({
  question,
  label = question,
  confirmLabel,
  keepLabel = "Keep",
  busy = false,
  size = "sm",
  className,
  questionClassName,
  onConfirm,
  onKeep,
}: Props) {
  const keepButton = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    keepButton.current?.focus();
  }, []);

  return (
    <div
      role="group"
      aria-label={label}
      className={cn("flex flex-wrap items-center gap-2", className)}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.stopPropagation();
        if (!busy) onKeep();
      }}
    >
      <span className={cn(size === "xs" ? "text-xs" : "text-sm", questionClassName)}>{question}</span>
      <div className="flex items-center gap-2">
        <Button size={size} variant="destructive" focusableWhenDisabled disabled={busy} className={ANSWER_CLASSES} onClick={onConfirm}>
          {busy ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden /> : null}
          {confirmLabel}
        </Button>
        <Button ref={keepButton} size={size} variant="ghost" focusableWhenDisabled disabled={busy} className={ANSWER_CLASSES} onClick={onKeep}>
          {keepLabel}
        </Button>
      </div>
    </div>
  );
}
