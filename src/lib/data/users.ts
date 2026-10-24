import { and, eq } from "drizzle-orm";
import { db, type Executor } from "@/db";
import { users, type User } from "@/db/schema";
import { hashPassword } from "@/lib/password";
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
    return { user: existing, created: false };
  }
  if (!input.name || !input.password) {
    throw new DataError("invalid", `No account exists for ${input.email}; provide a name and password to create one`);
  }
  const user = await createUser({ name: input.name, email: input.email, password: input.password }, executor);
  return { user, created: true };
}
