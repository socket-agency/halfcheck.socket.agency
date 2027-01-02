import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";

const DEFAULT_URL = "https://halfcheck.socket.agency";
const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];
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

function mayDefineTheKey(entry: string): boolean {
  const stats = statSync(entry);
  if (stats.isDirectory()) return false;
  return !stats.isFile() || DEFINES_THE_KEY.test(readFileSync(entry, "utf8"));
}

function projectMayDefineTheKey(directory: string): boolean {
  try {
    return readdirSync(directory)
      .filter((name) => name.startsWith(".env"))
      .some((name) => mayDefineTheKey(path.join(directory, name)));
  } catch {
    return true;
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
  if (projectMayDefineTheKey(directory)) {
    throw new Error(
      "An env file in the working directory defines HALFCHECK_API_KEY or cannot be read, so the key is not used; keep the key in the secrets file of your shell",
    );
  }
  return { endpoint: boardEndpoint(args), apiKey };
}
