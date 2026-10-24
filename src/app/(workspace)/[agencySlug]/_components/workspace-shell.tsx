"use client";

import { usePathname } from "next/navigation";
import { Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Wordmark } from "@/components/wordmark";
import { Sidebar } from "./sidebar";

/** Fixed sidebar from `lg` up; a top bar with a slide-in sheet below that. */
export function WorkspaceShell({ children }: { children: React.ReactNode }) {
  // Keyed by path so the sheet remounts closed after every navigation.
  const pathname = usePathname();

  return (
    <div className="flex h-dvh overflow-hidden">
      <aside className="hidden w-60 shrink-0 border-r border-border bg-card lg:block">
        <Sidebar />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-12 shrink-0 items-center gap-2 border-b border-border bg-card px-3 lg:hidden">
          <Sheet key={pathname}>
            <SheetTrigger render={<Button variant="ghost" size="icon" aria-label="Open navigation" />}>
              <Menu />
            </SheetTrigger>
            <SheetContent side="left" className="w-72 p-0" showCloseButton={false}>
              <SheetTitle className="sr-only">Navigation</SheetTitle>
              <SheetDescription className="sr-only">Agency pages and projects</SheetDescription>
              <Sidebar />
            </SheetContent>
          </Sheet>
          <Wordmark className="text-sm" />
        </header>
        <main className="min-h-0 flex-1 overflow-auto">{children}</main>
      </div>
    </div>
  );
}
