import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Wordmark } from "@/components/wordmark";
import { findPendingInvite } from "@/lib/data/invites";
import { AcceptInviteForm } from "./_components/accept-invite-form";

export const metadata: Metadata = { title: "Accept your invite", robots: { index: false }, referrer: "no-referrer" };

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const invite = await findPendingInvite(token);
  const place = invite ? (invite.projectName ? `${invite.projectName} at ${invite.agencyName}` : invite.agencyName) : null;

  return (
    <div className="flex min-h-dvh flex-col">
      <main className="bg-noise relative flex flex-1 items-center justify-center bg-card px-4 py-12">
        <div className="relative z-10 w-full max-w-sm">
          <Wordmark className="mb-10 block text-sm text-muted-foreground" />
          {invite && place && invite.hasAccount ? (
            <div className="space-y-6">
              <div className="space-y-1.5">
                <h1 className="text-2xl font-semibold text-foreground">You already have an account</h1>
                <p className="text-sm text-muted-foreground">
                  <span className="text-foreground">{invite.email}</span> already has an account, so this link has
                  nothing to set up. Sign in, then ask {invite.inviterName ?? "the person who invited you"} to add you
                  to {place} again. It takes effect at once.
                </p>
              </div>
              <Button size="lg" className="h-11 w-full text-base hover:bg-primary/90" render={<Link href="/login" />}>
                Go to sign in
              </Button>
            </div>
          ) : invite && place ? (
            <AcceptInviteForm token={token} email={invite.email} place={place} inviterName={invite.inviterName} />
          ) : (
            <div className="space-y-6">
              <div className="space-y-1.5">
                <h1 className="text-2xl font-semibold text-foreground">This invite link no longer works</h1>
                <p className="text-sm text-muted-foreground">
                  It was already used, it expired, or a newer invite replaced it. Ask the person who invited you to send
                  a new invite. If you already set up your account, sign in.
                </p>
              </div>
              <Button size="lg" className="h-11 w-full text-base hover:bg-primary/90" render={<Link href="/login" />}>
                Go to sign in
              </Button>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
