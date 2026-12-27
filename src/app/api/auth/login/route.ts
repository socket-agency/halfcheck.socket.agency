import { NextResponse } from "next/server";
import { setSessionCookie, signSessionToken } from "@/lib/auth";
import { findUserByEmail } from "@/lib/data/users";
import { jsonError, parseJson } from "@/lib/http";
import { hashPassword, verifyPassword } from "@/lib/password";
import { loginLimiter } from "@/lib/rate-limit";
import { loginSchema } from "@/lib/schemas/auth";
import type { CurrentUser } from "@/lib/types";

export async function POST(request: Request) {
  const body = await parseJson(request);
  if (body.error) return body.error;
  const parsed = loginSchema.safeParse(body.data);
  if (!parsed.success) return jsonError(400, "Email and password are required");
  const { email, password } = parsed.data;

  let allowed: boolean;
  try {
    const verdict = await loginLimiter.limit(email);
    if (verdict.reason === "timeout") throw new Error("The rate-limit store timed out");
    allowed = verdict.success;
  } catch (failure) {
    console.error("Login rate limiter is unreachable", failure);
    return jsonError(503, "Sign-in is temporarily unavailable. Please try again in a minute.");
  }
  if (!allowed) return jsonError(429, "Too many login attempts. Please try again later.");

  const user = await findUserByEmail(email);
  if (!user || user.isDeleted) {
    // Spend the same time as a real verification so timing does not reveal which emails exist.
    await hashPassword(password);
    return jsonError(401, "Invalid credentials");
  }
  if (!(await verifyPassword(user.password, password))) return jsonError(401, "Invalid credentials");

  const current: CurrentUser = {
    id: user.id,
    name: user.name,
    email: user.email,
    avatarUrl: user.avatarUrl,
    lastActiveAgencyId: user.lastActiveAgencyId,
  };
  const response = NextResponse.json({ user: current });
  setSessionCookie(response, await signSessionToken(user));
  return response;
}
