"use client";

import { useRef, useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { type DateSegments as Parts, segmentsToIso } from "@/lib/dates";
import { cn } from "@/lib/utils";

const LAST_SEGMENT: keyof Parts = "day";

const split = (iso: string | null): Parts => {
  const [year = "", month = "", day = ""] = iso ? iso.split("-") : [];
  return { year, month, day };
};

const sameParts = (a: Parts, b: Parts) => a.year === b.year && a.month === b.month && a.day === b.day;

/**
 * Three numeric segments (year, month, day).
 * Typing the full width of a segment moves to the next.
 */
export function DateField({
  label,
  value,
  onChange,
  disabled,
  className,
}: {
  label: string;
  value: string | null;
  onChange: (iso: string | null) => void;
  disabled?: boolean;
  className?: string;
}) {
  const [parts, setParts] = useState<Parts>(() => split(value));
  const [committed, setCommitted] = useState(value);
  const [editing, setEditing] = useState(false);
  if (value !== committed) {
    setCommitted(value);
    if (!editing || sameParts(parts, split(committed))) setParts(split(value));
  }
  const monthRef = useRef<HTMLInputElement>(null);
  const dayRef = useRef<HTMLInputElement>(null);

  function update(key: keyof Parts, raw: string, max: number, next?: React.RefObject<HTMLInputElement | null>) {
    const digits = raw.replace(/\D/g, "").slice(0, max);
    const nextParts = { ...parts, [key]: digits };
    setParts(nextParts);
    if (key === LAST_SEGMENT) commit(nextParts, "typing");
    if (digits.length === max) next?.current?.focus();
  }

  function commit(candidate: Parts, stage: "typing" | "done") {
    const iso = segmentsToIso(candidate, stage);
    if (iso && iso !== committed) {
      setCommitted(iso);
      onChange(iso);
    }
  }

  function leave(event: React.FocusEvent<HTMLDivElement>) {
    if (event.currentTarget.contains(event.relatedTarget)) return;
    const onlyTheWindowLostFocus = !document.hasFocus() || event.currentTarget.contains(document.activeElement);
    if (onlyTheWindowLostFocus) return;
    commit(parts, "done");
    setEditing(false);
    if (segmentsToIso(parts, "done") === null) setParts(split(value));
  }

  function selectContents(event: React.FocusEvent<HTMLInputElement>) {
    event.currentTarget.select();
  }

  function clear() {
    setParts({ year: "", month: "", day: "" });
    setCommitted(null);
    onChange(null);
  }

  const segment =
    "w-[4.5ch] bg-transparent text-center text-sm tabular-nums outline-none placeholder:text-muted-foreground/60 disabled:cursor-not-allowed";

  return (
    <div
      role="group"
      aria-label={label}
      onFocus={() => setEditing(true)}
      onBlur={leave}
      onMouseDown={(event) => {
        const typingHere = event.currentTarget.contains(document.activeElement);
        if (typingHere && !(event.target as HTMLElement).closest("input, button")) event.preventDefault();
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") commit(parts, "done");
        if (event.key === "Escape" && segmentsToIso(parts, "done") !== value) {
          event.stopPropagation();
          setParts(split(value));
        }
      }}
      className={cn(
        "flex h-7 items-center gap-0.5 rounded-lg border border-input px-1.5 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50",
        disabled && "opacity-50",
        className,
      )}
    >
      <input
        aria-label="Year"
        inputMode="numeric"
        placeholder="YYYY"
        value={parts.year}
        onChange={(event) => update("year", event.target.value, 4, monthRef)}
        onFocus={selectContents}
        disabled={disabled}
        className={cn(segment, "w-[5ch]")}
      />
      <span aria-hidden className="text-muted-foreground">-</span>
      <input
        ref={monthRef}
        aria-label="Month"
        inputMode="numeric"
        placeholder="MM"
        value={parts.month}
        onChange={(event) => update("month", event.target.value, 2, dayRef)}
        onFocus={selectContents}
        disabled={disabled}
        className={cn(segment, "w-[3ch]")}
      />
      <span aria-hidden className="text-muted-foreground">-</span>
      <input
        ref={dayRef}
        aria-label="Day"
        inputMode="numeric"
        placeholder="DD"
        value={parts.day}
        onChange={(event) => update("day", event.target.value, 2)}
        onFocus={selectContents}
        disabled={disabled}
        className={cn(segment, "w-[3ch]")}
      />
      {value && !disabled ? (
        <Button type="button" variant="ghost" size="icon-xs" aria-label={`Clear ${label.toLowerCase()}`} onClick={clear} className="ml-0.5">
          <X />
        </Button>
      ) : null}
    </div>
  );
}
