import { headers } from "next/headers";
import { env } from "@/lib/env";
import { ownProjectSlug } from "@/lib/own-project";
import { requestOrigin } from "@/lib/request-origin";

export async function requestOwnProjectSlug(): Promise<string | null> {
  return ownProjectSlug(requestOrigin(await headers(), env.NEXT_PUBLIC_APP_URL));
}
