import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { listApiKeys } from "@/lib/data/api-keys";
import { canManageApiKeys } from "@/lib/permissions";
import { getWorkspace } from "@/lib/workspace";
import { AccessDenied } from "../_components/access-denied";
import { ApiKeysPanel } from "./_components/api-keys-panel";

/** The viewer's own keys for this agency; what a key may do follows the viewer's membership. */
export default async function ApiKeysPage({ params }: { params: Promise<{ agencySlug: string }> }) {
  const [user, { agencySlug }] = await Promise.all([getCurrentUser(), params]);
  if (!user) redirect("/login");
  const ws = await getWorkspace(user.id, agencySlug);
  if (!ws) notFound();
  if (!canManageApiKeys(ws.role, ws.agency.allowClientApiKeys)) {
    return <AccessDenied agencySlug={ws.agency.slug} what="API keys" who="agency staff, or clients when the agency allows it," />;
  }

  const keys = await listApiKeys(ws.agency.id, user.id);
  return <ApiKeysPanel agencySlug={ws.agency.slug} initialKeys={keys} />;
}
