"use client";

import { Bot } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { SessionsList } from "./sessions-list";

export function SessionsMenu({
  openCount,
  shown,
  onShownChange,
  ...list
}: {
  openCount: number;
  shown: boolean;
  onShownChange: (shown: boolean) => void;
} & React.ComponentProps<typeof SessionsList>) {
  return (
    <Popover open={shown} onOpenChange={onShownChange}>
      <PopoverTrigger render={<Button variant="outline" />}>
        <Bot aria-hidden data-icon="inline-start" />
        Sessions
        <span className="rounded-full bg-accent px-1.5 text-[11px] tabular-nums text-muted-foreground">
          {openCount}
          <span className="sr-only"> not ended</span>
        </span>
      </PopoverTrigger>
      <PopoverContent align="end" className="max-h-[min(36rem,var(--available-height))] w-96 max-w-[calc(100vw-2rem)] overflow-y-auto overscroll-contain p-3">
        <PopoverTitle>Sessions</PopoverTitle>
        <SessionsList {...list} />
      </PopoverContent>
    </Popover>
  );
}
