import { cn } from "@/lib/utils";

/** The product name with its two ember dots; the one place the brand gradient appears on a screen. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("font-semibold tracking-tight", className)} translate="no">
      plan<span className="text-gradient-brand">.</span>socket
      <span className="text-gradient-brand">.</span>agency
    </span>
  );
}
