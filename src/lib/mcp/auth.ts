import { db } from "@/db";
import { apiKeys } from "@/db/schema";
import { eq } from "drizzle-orm";
import type { UserRole } from "@/db/schema";
import { hashApiKey } from "@/lib/api-keys";

export interface ApiKeyInfo {
  userId: string;
  role: UserRole;
  keyId: string;
}

export async function verifyApiKey(
  token: string
): Promise<ApiKeyInfo | null> {
  const hash = await hashApiKey(token);

  const [key] = await db
    .select()
    .from(apiKeys)
    .where(eq(apiKeys.keyHash, hash))
    .limit(1);

  if (!key) return null;

  if (key.expiresAt && key.expiresAt < new Date()) return null;

  // Update lastUsedAt (fire-and-forget, don't block the response)
  db.update(apiKeys)
    .set({ lastUsedAt: new Date() })
    .where(eq(apiKeys.id, key.id))
    .then(() => {})
    .catch(() => {});

  return {
    userId: key.userId,
    role: key.role as UserRole,
    keyId: key.id,
  };
}
