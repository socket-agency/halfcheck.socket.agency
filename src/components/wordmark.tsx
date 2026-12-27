import { cn } from "@/lib/utils";

/**
 * The product name with its second half in ember; the one place the brand gradient appears on a screen.
 * `withDomain` spells out the address of the agency's own site after the name, in a quieter tone.
 */
export function Wordmark({ className, withDomain = false }: { className?: string; withDomain?: boolean }) {
  return (
    <span className={cn("font-semibold tracking-tight", className)} translate="no">
      half<span className="text-gradient-brand">check</span>
      {withDomain && <span className="font-normal text-muted-foreground">.socket.agency</span>}
    </span>
  );
}
