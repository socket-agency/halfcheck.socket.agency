import { readFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";

const DEFAULT_URL = "https://halfcheck.socket.agency";
const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];
const PROJECT_ENV_FILES = [".env", ".env.local", ".env.development", ".env.production", ".env.test"];
const DEFINES_THE_KEY = /^\s*(?:export\s+)?HALFCHECK_API_KEY\s*[=:]/m;

export interface BoardConfig {
  endpoint: URL;
  apiKey: string;
}

export interface ProgramStart {
  env: Record<string, string | undefined>;
  args: string[];
  directory: string;
}

function definesTheKey(file: string): boolean {
  try {
    return DEFINES_THE_KEY.test(readFileSync(file, "utf8"));
  } catch {
    return false;
  }
}

function boardEndpoint(args: string[]): URL {
  const { values } = parseArgs({ args, options: { url: { type: "string", default: DEFAULT_URL } } });
  if (!URL.canParse(values.url)) throw new Error("--url is not a valid address");
  const { protocol, hostname, origin } = new URL(values.url);
  const isLocal = protocol === "http:" && LOCAL_HOSTS.includes(hostname);
  if (protocol !== "https:" && !isLocal) throw new Error("--url has to start with https:// unless it names this computer");
  return new URL("/api/mcp", origin);
}

export function readConfig({ env, args, directory }: ProgramStart): BoardConfig | null {
  const apiKey = env.HALFCHECK_API_KEY?.trim();
  if (!apiKey) return null;
  const projectFile = PROJECT_ENV_FILES.find((name) => definesTheKey(path.join(directory, name)));
  if (projectFile) throw new Error(`${projectFile} in the working directory defines HALFCHECK_API_KEY, so the key is not used; keep it in the secrets file of your shell`);
  return { endpoint: boardEndpoint(args), apiKey };
}
