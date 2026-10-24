"use client";

import { useRef, useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface Parts {
  year: string;
  month: string;
  day: string;
}

const split = (iso: string | null): Parts => {
  const [year = "", month = "", day = ""] = iso ? iso.split("-") : [];
  return { year, month, day };
};

/** `YYYY-MM-DD` when every segment forms a real calendar date, else null. */
function toIso({ year, month, day }: Parts): string | null {
  if (year.length !== 4 || month.length === 0 || day.length === 0) return null;
  const y = Number(year);
  const m = Number(month);
  const d = Number(day);
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return `${year}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/**
 * Three numeric segments (year, month, day) that commit an ISO date once they
 * form a real one. Typing the full width of a segment moves to the next.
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
  if (value !== committed) {
    setCommitted(value);
    setParts(split(value));
  }
  const monthRef = useRef<HTMLInputElement>(null);
  const dayRef = useRef<HTMLInputElement>(null);

  function update(key: keyof Parts, raw: string, max: number, next?: React.RefObject<HTMLInputElement | null>) {
    const digits = raw.replace(/\D/g, "").slice(0, max);
    const nextParts = { ...parts, [key]: digits };
    setParts(nextParts);
    const iso = toIso(nextParts);
    if (iso && iso !== value) {
      setCommitted(iso);
      onChange(iso);
    }
    if (digits.length === max) next?.current?.focus();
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
