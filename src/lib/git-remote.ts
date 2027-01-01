const DEFAULT_PORTS: Record<string, string> = { "http:": "80", "https:": "443", "ssh:": "22", "git:": "9418" };
const WITH_SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i;
const WITH_USER = /^[^/@]*@([^/:@]+)(?::|(?=\/))(.+)$/;
const WITHOUT_USER = /^([^/:@]+)(?::(\d+)(?=\/)|:|(?=\/))(.+)$/;
const DOMAIN = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i;
const NEVER_IN_A_REPOSITORY_PATH = /[\s@:?#\\]/;

interface RemoteParts {
  host: string;
  port: string;
  path: string;
}

function partsOfUrl(text: string): RemoteParts | null {
  if (!URL.canParse(text)) return null;
  const { protocol, hostname, port, pathname } = new URL(text);
  if (!Object.hasOwn(DEFAULT_PORTS, protocol)) return null;
  return { host: hostname, port: port === DEFAULT_PORTS[protocol] ? "" : port, path: pathname };
}

function partsWithoutScheme(text: string): RemoteParts | null {
  const withUser = WITH_USER.exec(text);
  if (withUser) return { host: withUser[1], port: "", path: withUser[2] };
  const match = WITHOUT_USER.exec(text);
  return match ? { host: match[1], port: match[2] ?? "", path: match[3] } : null;
}

export function normalizeRemote(input: string): string | null {
  const text = input.trim();
  if (/\s/.test(text)) return null;
  const parts = WITH_SCHEME.test(text) ? partsOfUrl(text) : partsWithoutScheme(text);
  if (!parts || !DOMAIN.test(parts.host)) return null;
  const path = parts.path.replace(/^\/+|\/+$/g, "").replace(/(?:\/*\.git)+$/, "");
  if (!path || NEVER_IN_A_REPOSITORY_PATH.test(path)) return null;
  return `${parts.host.toLowerCase()}${parts.port ? `:${parts.port}` : ""}/${path}`;
}
