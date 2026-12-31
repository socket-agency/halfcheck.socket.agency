import { cn } from "@/lib/utils";

export function OwnProjectMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("shrink-0 rounded-full bg-[linear-gradient(135deg,#D4453A,#F0A868)]", className)}
    />
  );
}
