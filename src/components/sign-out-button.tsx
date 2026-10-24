"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/api-client";
import { cn } from "@/lib/utils";

/** Signs out of every device, since the server revokes all of the user's sessions. */
export function SignOutButton({ className }: { className?: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function signOut() {
    setPending(true);
    try {
      await apiFetch("/api/auth/logout", { method: "POST" });
      router.replace("/login");
      router.refresh();
    } catch (failure) {
      setPending(false);
      toast.error(failure instanceof Error ? failure.message : "Could not sign out");
    }
  }

  return (
    <Button variant="ghost" size="sm" onClick={signOut} disabled={pending} className={cn("text-muted-foreground", className)}>
      <LogOut aria-hidden data-icon="inline-start" />
      Sign out
    </Button>
  );
}
