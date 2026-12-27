"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { Menu, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Wordmark } from "@/components/wordmark";
import { ChatPanel } from "./chat/chat-panel";
import { Sidebar } from "./sidebar";

/** Fixed sidebar from `lg` up; a top bar with a slide-in sheet below that. */
export function WorkspaceShell({ children }: { children: React.ReactNode }) {
  // Keyed by path so the sheet remounts closed after every navigation.
  const pathname = usePathname();
  const [chatOpen, setChatOpen] = useState(false);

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
