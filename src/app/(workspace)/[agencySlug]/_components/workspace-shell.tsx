"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams, useSelectedLayoutSegments } from "next/navigation";
import { Menu, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Wordmark } from "@/components/wordmark";
import { useReturnToTab } from "@/hooks/use-return-to-tab";
import { useSidebarHidden } from "@/hooks/use-sidebar-hidden";
import { useTasksChanged } from "@/hooks/use-tasks-changed";
import { isSidebarShortcut } from "@/lib/sidebar-preference";
import { ChatPanel } from "./chat/chat-panel";
import { Sidebar, SidebarRail } from "./sidebar";

const SIDEBAR_SHORTCUT_LABEL = "Cmd/Ctrl+B";
const SIDEBAR_TOGGLE_SELECTOR = "[data-sidebar-toggle]";
const APPLE_PLATFORM = /Mac|iPhone|iPad/;
const SEGMENTS_ABOVE_THE_PAGE = 2;
const FIXED_SIDEBAR_WIDTH = "(min-width: 1024px)";

/** Fixed sidebar from `lg` up; a top bar with a slide-in sheet below that. */
export function WorkspaceShell({
  children,
  initialSidebarHidden,
}: {
  children: React.ReactNode;
  initialSidebarHidden: boolean;
}) {
  const pathname = usePathname();
  const repositoryFilter = useSearchParams().get("repositoryId") ?? "";
  const sheetClosesWhenThisChanges = `${pathname}?${repositoryFilter}`;
  const router = useRouter();
  const [chatOpen, setChatOpen] = useState(false);
  const [sidebarHidden, setSidebarHidden] = useSidebarHidden(initialSidebarHidden);
  const focusToggleNext = useRef(false);

  const toggleFromButton = useCallback(() => {
    focusToggleNext.current = true;
    setSidebarHidden(!sidebarHidden);
  }, [setSidebarHidden, sidebarHidden]);

  const renderedPath = useSelectedLayoutSegments().join("/");
  const shownPath = pathname.split("/").slice(SEGMENTS_ABOVE_THE_PAGE).join("/");
  const refreshWouldRebuildThePage = renderedPath !== shownPath;
  const refreshInPlace = () => {
    if (!refreshWouldRebuildThePage) router.refresh();
  };
  useTasksChanged(refreshInPlace);
  useReturnToTab(refreshInPlace);

  useEffect(() => {
    if (!focusToggleNext.current) return;
    focusToggleNext.current = false;
    document.querySelector<HTMLElement>(SIDEBAR_TOGGLE_SELECTOR)?.focus();
  }, [sidebarHidden]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const apple = APPLE_PLATFORM.test(navigator.platform);
      if (!isSidebarShortcut(event, { apple }) || !window.matchMedia(FIXED_SIDEBAR_WIDTH).matches) return;
      event.preventDefault();
      setSidebarHidden(!sidebarHidden);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [setSidebarHidden, sidebarHidden]);

  return (
    <div className="flex h-dvh overflow-hidden">
      {sidebarHidden ? (
        <aside className="hidden w-12 shrink-0 border-r border-border bg-card lg:block">
          <SidebarRail onShow={toggleFromButton} showHint={`Show sidebar (${SIDEBAR_SHORTCUT_LABEL})`} />
        </aside>
      ) : (
        <aside className="hidden w-60 shrink-0 border-r border-border bg-card lg:block">
          <Sidebar onHide={toggleFromButton} hideHint={`Hide sidebar (${SIDEBAR_SHORTCUT_LABEL})`} />
        </aside>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-12 shrink-0 items-center gap-2 border-b border-border bg-card px-3 lg:hidden">
          <Sheet key={sheetClosesWhenThisChanges}>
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
