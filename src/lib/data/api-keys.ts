import { and, desc, eq, gt, isNull, or } from "drizzle-orm";
import { db } from "@/db";
import { apiKeys, users, type ApiKey } from "@/db/schema";
import { generateApiKey, hashApiKey } from "@/lib/api-keys";
import type { CreateApiKeyInput } from "@/lib/schemas/api-key";

/** Everything about a key except its hash. */
const publicKeyColumns = {
  id: apiKeys.id,
  userId: apiKeys.userId,
  agencyId: apiKeys.agencyId,
  name: apiKeys.name,
  keyPrefix: apiKeys.keyPrefix,
  lastUsedAt: apiKeys.lastUsedAt,
  createdAt: apiKeys.createdAt,
  expiresAt: apiKeys.expiresAt,
};
export type PublicApiKey = Omit<ApiKey, "keyHash">;

/** Mints a key for the user inside one agency; the raw secret is returned exactly once. */
export async function createApiKey(
  agencyId: string,
  userId: string,
  input: CreateApiKeyInput,
): Promise<{ key: PublicApiKey; raw: string }> {
  const { raw, hash, prefix } = await generateApiKey();
  const [key] = await db
    .insert(apiKeys)
    .values({
      agencyId,
      userId,
      name: input.name,
      keyHash: hash,
      keyPrefix: prefix,
      expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
    })
    .returning(publicKeyColumns);
  return { key, raw };
}

export async function listApiKeys(agencyId: string, userId: string): Promise<PublicApiKey[]> {
  return db
    .select(publicKeyColumns)
    .from(apiKeys)
    .where(and(eq(apiKeys.agencyId, agencyId), eq(apiKeys.userId, userId)))
    .orderBy(desc(apiKeys.createdAt), desc(apiKeys.id));
}

/** Resolves a presented secret to a live, unexpired key of a live user and stamps its use. */
export async function findApiKey(
  raw: string,
): Promise<{ keyId: string; userId: string; agencyId: string } | null> {
  const keyHash = await hashApiKey(raw);
  const now = new Date();
  const [row] = await db
    .select({ keyId: apiKeys.id, userId: apiKeys.userId, agencyId: apiKeys.agencyId })
    .from(apiKeys)
    .innerJoin(users, eq(apiKeys.userId, users.id))
    .where(
      and(
        eq(apiKeys.keyHash, keyHash),
        eq(users.isDeleted, false),
        or(isNull(apiKeys.expiresAt), gt(apiKeys.expiresAt, now)),
      ),
    )
    .limit(1);
  if (!row) return null;

  await db.update(apiKeys).set({ lastUsedAt: now }).where(eq(apiKeys.id, row.keyId));
  return row;
}

export async function revokeApiKey(agencyId: string, userId: string, keyId: string): Promise<boolean> {
  const [removed] = await db
    .delete(apiKeys)
    .where(and(eq(apiKeys.id, keyId), eq(apiKeys.agencyId, agencyId), eq(apiKeys.userId, userId)))
    .returning({ id: apiKeys.id });
  return removed !== undefined;
}
