"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { LogIn, RefreshCw } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { SESSION_ENDED } from "@/lib/api-client";
import { loginHref } from "@/lib/next-path";
import { cn } from "@/lib/utils";

interface RefreshErrorProps {
  error: string;
  onRetry?: () => void;
  className?: string;
}

export function RefreshError({ error, onRetry, className }: RefreshErrorProps) {
  const pathname = usePathname();
  const query = useSearchParams().toString();
  return (
    <div role="alert" className={cn("flex items-center justify-between gap-3 bg-primary/10 text-sm text-primary", className)}>
      <span>{error}</span>
      {error === SESSION_ENDED ? (
        <Link
          href={loginHref(query ? `${pathname}?${query}` : pathname)}
          target="_blank"
          rel="noopener"
          className={buttonVariants({ size: "sm", variant: "ghost" })}
        >
          <LogIn aria-hidden data-icon="inline-start" />
          Sign in
          <span className="sr-only">(opens a new tab)</span>
        </Link>
      ) : onRetry ? (
        <Button size="sm" variant="ghost" onClick={onRetry}>
          <RefreshCw aria-hidden data-icon="inline-start" />
          Retry
        </Button>
      ) : null}
    </div>
  );
}
