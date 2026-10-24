import { hash, verify } from "@node-rs/argon2";

// Argon2id with explicit parameters (OWASP: 64 MiB, 3 iterations, 1 lane).
// Kept free of Next.js and database imports so seeds and tests can use it.
const ARGON2_OPTIONS = {
  memoryCost: 65536,
  timeCost: 3,
  parallelism: 1,
  algorithm: 2,
} as const;

export async function hashPassword(password: string): Promise<string> {
  return hash(password, ARGON2_OPTIONS);
}

export async function verifyPassword(
  storedHash: string,
  password: string,
): Promise<boolean> {
  return verify(storedHash, password);
}
