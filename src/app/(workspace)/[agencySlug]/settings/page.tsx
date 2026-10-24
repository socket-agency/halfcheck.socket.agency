import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { canManageAgency } from "@/lib/permissions";
import { getWorkspace } from "@/lib/workspace";
import { AccessDenied } from "../_components/access-denied";
import { AgencySettingsForm } from "./_components/agency-settings-form";

export default async function AgencySettingsPage({ params }: { params: Promise<{ agencySlug: string }> }) {
  const [user, { agencySlug }] = await Promise.all([getCurrentUser(), params]);
  if (!user) redirect("/login");
  const ws = await getWorkspace(user.id, agencySlug);
  if (!ws) notFound();
  if (!canManageAgency(ws.role)) return <AccessDenied agencySlug={ws.agency.slug} what="the agency settings" who="owners" />;

  return (
    <div className="mx-auto w-full max-w-xl space-y-8 p-4 sm:p-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Agency settings</h1>
        <p className="text-sm text-muted-foreground">
          Lives at <span className="font-mono">/{ws.agency.slug}</span>. The address cannot be changed.
        </p>
      </div>
      <AgencySettingsForm agency={{ slug: ws.agency.slug, name: ws.agency.name, allowClientApiKeys: ws.agency.allowClientApiKeys }} />
    </div>
  );
}
