import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { getCurrentUser } from "@/lib/auth";
import { listAccessibleAgencies, type AccessibleAgency } from "@/lib/data/agencies";
import { env } from "@/lib/env";
import { requestHost } from "@/lib/request-origin";
import { CreateAgencyDialog } from "./_components/create-agency-dialog";

export const metadata: Metadata = { title: "Your agencies" };

function standing(agency: AccessibleAgency): string {
  if (agency.agencyRole === "owner") return "Owner";
  if (agency.agencyRole === "member") return "Member";
  return "Client";
}

export default async function AgenciesPage({
  searchParams,
}: {
  searchParams: Promise<{ create?: string | string[] }>;
}) {
  const [user, { create }, requestHeaders] = await Promise.all([getCurrentUser(), searchParams, headers()]);
  const agencies = user ? await listAccessibleAgencies(user.id) : [];
  const openCreate = create === "1";

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold">Your agencies</h1>
          <p className="text-sm text-muted-foreground">
            {agencies.length === 0
              ? "You are not part of an agency yet."
              : "Pick the agency you want to work in."}
          </p>
        </div>
        <CreateAgencyDialog siteHost={requestHost(requestHeaders, env.NEXT_PUBLIC_APP_URL)} defaultOpen={openCreate} />
      </div>

      {agencies.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border px-6 py-12 text-center">
          <p className="text-base font-medium">Start with an agency</p>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
            An agency holds your projects, boards and people. Create one now, or ask the agency you
            work with to add your account.
          </p>
        </div>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {agencies.map((agency) => (
            <li key={agency.id}>
              <Link
                href={`/${agency.slug}`}
                className="group flex items-center justify-between gap-4 rounded-xl border border-border bg-card p-5 outline-none transition-colors hover:border-foreground/20 hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <div className="min-w-0">
                  <p className="truncate text-base font-medium">{agency.name}</p>
                  <p className="truncate font-mono text-xs text-muted-foreground">/{agency.slug}</p>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <Badge variant="outline">{standing(agency)}</Badge>
                  <ArrowRight
                    aria-hidden
                    className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none"
                  />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
