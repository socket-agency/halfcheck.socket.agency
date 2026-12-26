import { and, eq, sql } from "drizzle-orm";
import { db, type Executor } from "@/db";
import { users, type User } from "@/db/schema";
import { isUniqueViolation } from "@/lib/http";
import { hashPassword, verifyPassword } from "@/lib/password";
import type { CurrentUser } from "@/lib/types";
import { DataError } from "./errors";

/** Finds an account by (already lowercased) email, including deactivated ones. */
export async function findUserByEmail(email: string, executor: Executor = db): Promise<User | null> {
  const [user] = await executor.select().from(users).where(eq(users.email, email)).limit(1);
  return user ?? null;
}

export async function getUserById(userId: string): Promise<User | null> {
  const [user] = await db
    .select()
    .from(users)
    .where(and(eq(users.id, userId), eq(users.isDeleted, false)))
    .limit(1);
  return user ?? null;
}

export async function createUser(
  input: { name: string; email: string; password: string },
  executor: Executor = db,
): Promise<User> {
  const [user] = await executor
    .insert(users)
    .values({ name: input.name, email: input.email, password: await hashPassword(input.password) })
    .returning();
  return user;
}

/**
 * The account a membership should attach to: an existing live user, or a new
 * one when `name` and `password` are supplied. Deactivated accounts block
 * their email until an owner restores them.
 */
export async function resolveOrCreateUser(
  input: { email: string; name?: string; password?: string },
  executor: Executor = db,
): Promise<{ user: User; created: boolean }> {
  const existing = await findUserByEmail(input.email, executor);
  if (existing) {
    if (existing.isDeleted) {
      throw new DataError("conflict", `The account for ${input.email} has been deactivated`);
    }
    if (input.name || input.password) {
      throw new DataError(
        "conflict",
        `An account for ${input.email} already exists, so the name and password were not used. Add it as an existing account, and only if you know who holds it.`,
      );
    }
    return { user: existing, created: false };
  }
  if (!input.name || !input.password) {
    throw new DataError("invalid", `No account exists for ${input.email}; provide a name and password to create one`);
  }
  const user = await createUser({ name: input.name, email: input.email, password: input.password }, executor);
  return { user, created: true };
}

export const currentUserColumns = {
  id: users.id,
  name: users.name,
  email: users.email,
  avatarUrl: users.avatarUrl,
  lastActiveAgencyId: users.lastActiveAgencyId,
};

/** The public shape of a live account, or null when unknown or deactivated. */
export async function getCurrentUserById(userId: string): Promise<CurrentUser | null> {
  const [user] = await db
    .select(currentUserColumns)
    .from(users)
    .where(and(eq(users.id, userId), eq(users.isDeleted, false)))
    .limit(1);
  return user ?? null;
}

export async function verifyUserPassword(userId: string, password: string): Promise<boolean> {
  const [user] = await db.select({ password: users.password }).from(users).where(eq(users.id, userId)).limit(1);
  return user ? verifyPassword(user.password, password) : false;
}

/** Renames and/or re-addresses an account. The email is unique across every account, deactivated ones included. */
export async function updateProfile(
  userId: string,
  input: { name?: string; email?: string },
): Promise<CurrentUser | null> {
  try {
    const [user] = await db.update(users).set(input).where(eq(users.id, userId)).returning(currentUserColumns);
    return user ?? null;
  } catch (err) {
    if (isUniqueViolation(err)) throw new DataError("conflict", "A user with this email already exists");
    throw err;
  }
}

/** Stores the new hash and bumps the token version so every existing session is revoked. */
export async function setPassword(userId: string, password: string): Promise<number> {
  const [user] = await db
    .update(users)
    .set({ password: await hashPassword(password), tokenVersion: sql`${users.tokenVersion} + 1` })
    .where(eq(users.id, userId))
    .returning({ tokenVersion: users.tokenVersion });
  return user.tokenVersion;
}
