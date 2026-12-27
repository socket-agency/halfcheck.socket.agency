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
 * The live account that a membership attaches to, or null when the address
 * has none. A deactivated account blocks its email until it is restored.
 */
export async function findAccountForMembership(email: string, executor: Executor = db): Promise<User | null> {
  const existing = await findUserByEmail(email, executor);
  if (existing?.isDeleted) throw new DataError("conflict", `The account for ${email} has been deactivated`);
  return existing;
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
