import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { listApiKeys } from "@/lib/data/api-keys";
import { env } from "@/lib/env";
import { canManageApiKeys, seesSessions } from "@/lib/permissions";
import { requestOrigin } from "@/lib/request-origin";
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

  const [keys, requestHeaders] = await Promise.all([listApiKeys(ws.agency.id, user.id), headers()]);
  const mcpUrl = `${requestOrigin(requestHeaders, env.NEXT_PUBLIC_APP_URL)}/api/mcp`;
  return <ApiKeysPanel agencySlug={ws.agency.slug} initialKeys={keys} mcpUrl={mcpUrl} showsSessions={seesSessions(ws.role)} />;
}
