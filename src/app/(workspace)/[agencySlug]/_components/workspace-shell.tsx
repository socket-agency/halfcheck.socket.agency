"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Menu, PanelLeftOpen, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Wordmark } from "@/components/wordmark";
import { isSidebarShortcut, sidebarCookie } from "@/lib/sidebar-preference";
import { ChatPanel } from "./chat/chat-panel";
import { Sidebar } from "./sidebar";

const SIDEBAR_SHORTCUT_LABEL = "Cmd/Ctrl+B";

/** Fixed sidebar from `lg` up; a top bar with a slide-in sheet below that. */
export function WorkspaceShell({
  children,
  initialSidebarHidden,
}: {
  children: React.ReactNode;
  initialSidebarHidden: boolean;
}) {
  // Keyed by path so the sheet remounts closed after every navigation.
  const pathname = usePathname();
  const [chatOpen, setChatOpen] = useState(false);
  const [sidebarHidden, setSidebarHidden] = useState(initialSidebarHidden);

  const toggleSidebar = useCallback(() => setSidebarHidden((hidden) => !hidden), []);

  useEffect(() => {
    document.cookie = sidebarCookie(sidebarHidden);
  }, [sidebarHidden]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (!isSidebarShortcut(event)) return;
      event.preventDefault();
      toggleSidebar();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toggleSidebar]);

  return (
    <div className="flex h-dvh overflow-hidden">
      {sidebarHidden ? (
        <div className="hidden w-11 shrink-0 justify-center border-r border-border bg-card pt-3 lg:flex">
          <Tooltip>
            <TooltipTrigger
              render={<Button variant="ghost" size="icon-sm" aria-label="Show sidebar" onClick={toggleSidebar} />}
            >
              <PanelLeftOpen />
            </TooltipTrigger>
            <TooltipContent side="right">Show sidebar ({SIDEBAR_SHORTCUT_LABEL})</TooltipContent>
          </Tooltip>
        </div>
      ) : (
        <aside className="hidden w-60 shrink-0 border-r border-border bg-card lg:block">
          <Sidebar onHide={toggleSidebar} hideHint={`Hide sidebar (${SIDEBAR_SHORTCUT_LABEL})`} />
        </aside>
      )}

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
        <main className="min-h-0 flex-1 overflow-auto max-sm:pb-16">{children}</main>
      </div>

      <Button
        type="button"
        onClick={() => setChatOpen(true)}
        aria-label="Open assistant"
        aria-haspopup="dialog"
        className="fixed right-4 bottom-4 z-40 size-11 rounded-full shadow-lg shadow-black/40 hover:bg-primary/90"
      >
        <Sparkles />
      </Button>
      <ChatPanel open={chatOpen} onOpenChange={setChatOpen} />
    </div>
  );
}
