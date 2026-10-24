"use client";

import Link from "next/link";
import { Check, ChevronsUpDown, Plus } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { useWorkspace } from "./workspace-provider";

export function AgencySwitcher() {
  const { agency, agencies } = useWorkspace();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Current agency: ${agency.name}. Switch agency`}
        className="flex w-full items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 py-2 text-left text-sm outline-none transition-colors hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50 aria-expanded:bg-accent"
      >
        <span className="min-w-0">
          <span className="block truncate font-medium">{agency.name}</span>
          <span className="block truncate font-mono text-xs text-muted-foreground">/{agency.slug}</span>
        </span>
        <ChevronsUpDown aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Agencies</DropdownMenuLabel>
          {agencies.map((candidate) => {
            const current = candidate.id === agency.id;
            return (
              <DropdownMenuItem
                key={candidate.id}
                render={<Link href={`/${candidate.slug}`} />}
                className={cn("cursor-pointer", current && "font-medium")}
              >
                <span className="flex-1 truncate">{candidate.name}</span>
                {current ? <Check aria-label="Current" className="text-primary" /> : null}
              </DropdownMenuItem>
            );
          })}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem render={<Link href="/agencies" />} className="cursor-pointer">
          All agencies
        </DropdownMenuItem>
        <DropdownMenuItem render={<Link href="/agencies?create=1" />} className="cursor-pointer">
          <Plus aria-hidden />
          Create agency
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
