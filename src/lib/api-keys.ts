// Raw MCP keys look like `sk_live_<43 base64url chars>`; only the SHA-256 is
// stored, and the first 16 characters are kept as a display prefix.
export const API_KEY_PREFIX_LENGTH = 16;

async function sha256Hex(data: string): Promise<string> {
  const encoded = new TextEncoder().encode(data);
  const digest = await crypto.subtle.digest("SHA-256", encoded);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function hashApiKey(raw: string): Promise<string> {
  return sha256Hex(raw);
}

export function apiKeyPrefix(raw: string): string {
  return raw.slice(0, API_KEY_PREFIX_LENGTH);
}

export async function generateApiKey(): Promise<{
  raw: string;
  hash: string;
  prefix: string;
}> {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  const base64 = btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  const raw = `sk_live_${base64}`;
  return { raw, hash: await hashApiKey(raw), prefix: apiKeyPrefix(raw) };
}
