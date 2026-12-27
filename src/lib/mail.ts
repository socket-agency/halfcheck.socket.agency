import { env } from "@/lib/env";

export interface MailConfig {
  apiKey: string;
  from: string;
  /** Where emailed links point. It comes from configuration only, never from a request. */
  appOrigin: string;
}

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
}

const PROVIDER_URL = "https://api.resend.com/emails";
const SEND_TIMEOUT_MS = 10_000;

/** Outbound email works only when the provider key, the sender address and the app's own address are all set. */
export function readMailConfig(source: {
  RESEND_API_KEY?: string;
  MAIL_FROM?: string;
  NEXT_PUBLIC_APP_URL?: string;
}): MailConfig | null {
  if (!source.RESEND_API_KEY || !source.MAIL_FROM || !source.NEXT_PUBLIC_APP_URL) return null;
  return {
    apiKey: source.RESEND_API_KEY,
    from: source.MAIL_FROM,
    appOrigin: new URL(source.NEXT_PUBLIC_APP_URL).origin,
  };
}

/** New accounts are created through an emailed invite, so this also decides whether anyone new can join. */
export function isMailConfigured(): boolean {
  return readMailConfig(env) !== null;
}

/** The origin that invite links start with. A host named by a request could be forged, so none is used. */
export function inviteLinkOrigin(): string {
  const config = readMailConfig(env);
  if (!config) throw new Error("Outbound email is not configured");
  return config.appOrigin;
}

export async function sendMail(message: MailMessage, config: MailConfig | null = readMailConfig(env)): Promise<void> {
  if (!config) throw new Error("Outbound email is not configured");
  const response = await fetch(PROVIDER_URL, {
    method: "POST",
    headers: { authorization: `Bearer ${config.apiKey}`, "content-type": "application/json" },
    body: JSON.stringify({ from: config.from, to: [message.to], subject: message.subject, text: message.text }),
    signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`The mail provider answered ${response.status}`);
}
