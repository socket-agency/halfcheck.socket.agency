import { cn } from "@/lib/utils";

/** The product name with its second half in ember; the one place the brand gradient appears on a screen. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("font-semibold tracking-tight", className)} translate="no">
      half<span className="text-gradient-brand">check</span>
    </span>
  );
}
