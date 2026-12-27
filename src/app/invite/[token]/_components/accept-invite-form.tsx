"use client";

import { useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError, apiFetch } from "@/lib/api-client";

const MIN_PASSWORD_LENGTH = 8;

interface Props {
  token: string;
  email: string;
  /** "Project at Agency" or the agency's name. */
  place: string;
  inviterName: string | null;
  hasAccount: boolean;
}

export function AcceptInviteForm({ token, email, place, inviterName, hasAccount }: Props) {
  const router = useRouter();
  const id = useId();
  const nameRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!hasAccount) {
      const missingName = name.trim() === "" ? "Enter your name" : null;
      const weakPassword =
        password.length < MIN_PASSWORD_LENGTH ? `Use at least ${MIN_PASSWORD_LENGTH} characters` : null;
      setNameError(missingName);
      setPasswordError(weakPassword);
      if (missingName) return nameRef.current?.focus();
      if (weakPassword) return passwordRef.current?.focus();
    }

    setSubmitting(true);
    try {
      const result = await apiFetch<{ signedIn: boolean; next: string }>("/api/invites/accept", {
        json: hasAccount ? { token } : { token, name: name.trim(), password },
      });
      router.replace(result.next);
      router.refresh();
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : "Could not accept the invite. Try again.");
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-6">
      <div className="space-y-1.5">
        <h1 className="text-2xl font-semibold text-foreground">Join {place}</h1>
        <p className="text-sm text-muted-foreground">
          {inviterName ? `${inviterName} invited` : "You are invited as"} <span className="text-foreground">{email}</span>.{" "}
          {hasAccount
            ? "You already have an account with this email, so there is nothing to set up. Accept, then sign in with your usual password."
            : "Choose your name and a password. You will sign in with this email."}
        </p>
      </div>

      {hasAccount ? null : (
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor={`${id}-name`}>Your name</Label>
            <Input
              ref={nameRef}
              id={`${id}-name`}
              name="name"
              autoComplete="name"
              required
              maxLength={200}
              value={name}
              onChange={(event) => setName(event.target.value)}
              aria-invalid={nameError ? true : undefined}
              aria-describedby={nameError ? `${id}-name-error` : undefined}
              className="h-11 px-3.5"
            />
            {nameError ? (
              <p id={`${id}-name-error`} role="alert" className="text-xs text-primary">
                {nameError}
              </p>
            ) : null}
          </div>

          <div className="space-y-2">
            <Label htmlFor={`${id}-password`}>Password</Label>
            <Input
              ref={passwordRef}
              id={`${id}-password`}
              name="password"
              type="password"
              autoComplete="new-password"
              required
              minLength={MIN_PASSWORD_LENGTH}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              aria-invalid={passwordError ? true : undefined}
              aria-describedby={`${id}-password-hint`}
              className="h-11 px-3.5"
            />
            <p
              id={`${id}-password-hint`}
              role={passwordError ? "alert" : undefined}
              className={passwordError ? "text-xs text-primary" : "text-xs text-muted-foreground"}
            >
              {passwordError ?? `At least ${MIN_PASSWORD_LENGTH} characters.`}
            </p>
          </div>
        </div>
      )}

      {error ? (
        <p role="alert" className="rounded-lg bg-primary/10 px-3 py-2 text-sm text-primary">
          {error}
        </p>
      ) : null}

      <Button type="submit" size="lg" disabled={submitting} className="h-11 w-full text-base hover:bg-primary/90">
        {submitting ? (
          <>
            <Loader2 className="animate-spin" aria-hidden />
            {hasAccount ? "Accepting…" : "Creating your account…"}
          </>
        ) : (
          <>
            {hasAccount ? "Accept and go to sign in" : "Create account"}
            <ArrowRight aria-hidden data-icon="inline-end" />
          </>
        )}
      </Button>
    </form>
  );
}
