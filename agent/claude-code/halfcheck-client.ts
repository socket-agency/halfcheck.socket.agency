import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { z } from "zod";
import type { BoardMessage, BoardSession } from "./messages";

const DEFAULT_URL = "https://halfcheck.socket.agency";
const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];

export interface BoardConfig {
  endpoint: URL;
  apiKey: string;
}

export function readConfig(env: Record<string, string | undefined>): BoardConfig | null {
  const apiKey = env.HALFCHECK_API_KEY?.trim();
  if (!apiKey) return null;
  const address = env.HALFCHECK_URL?.trim() || DEFAULT_URL;
  if (!URL.canParse(address)) throw new Error("HALFCHECK_URL is not a valid address");
  const { protocol, hostname, origin } = new URL(address);
  const isLocal = protocol === "http:" && LOCAL_HOSTS.includes(hostname);
  if (protocol !== "https:" && !isLocal) throw new Error("HALFCHECK_URL has to start with https:// unless it names this computer");
  return { endpoint: new URL("/api/mcp", origin), apiKey };
}

export class BoardRefusal extends Error {}

export type SessionName = { claudeSessionId: string } | { sessionId: string; projectSlug?: string };

export interface WaitingMessages {
  session: BoardSession | null;
  messages: BoardMessage[];
}

export interface HalfcheckClient {
  peekMessages(named: SessionName): Promise<WaitingMessages>;
  markRead(sessionId: string, throughSeq: number): Promise<void>;
}

const waitingMessagesSchema = z.object({
  session: z.object({ id: z.string(), project: z.string() }).nullable(),
  messages: z.array(
    z.object({
      seq: z.number(),
      taskId: z.string(),
      taskTitle: z.string(),
      authorName: z.string(),
      authorRole: z.string().nullable(),
      body: z.string(),
      createdAt: z.string(),
    }),
  ),
});

const toolAnswerSchema = z.object({
  isError: z.boolean().optional(),
  content: z.array(z.object({ type: z.literal("text"), text: z.string() })).min(1),
});

const refusalSchema = z.object({ error: z.string() });

type Fetch = (url: string | URL, init?: RequestInit) => Promise<Response>;

const withoutServerStream =
  (fetch: Fetch): Fetch =>
  async (url, init) =>
    init?.method === "POST" ? fetch(url, init) : new Response(null, { status: 405 });

async function withinTime<T>(timeoutMs: number, work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Halfcheck did not answer within ${timeoutMs} ms`)), timeoutMs);
  });
  try {
    return await Promise.race([work, expired]);
  } finally {
    clearTimeout(timer);
  }
}

interface ClientOptions extends BoardConfig {
  timeoutMs: number;
  fetch?: Fetch;
}

export function createHalfcheckClient({ endpoint, apiKey, timeoutMs, fetch = globalThis.fetch }: ClientOptions): HalfcheckClient {
  let connection: { client: Client; ready: Promise<void> } | null = null;
  const projectOfSession = new Map<string, string>();

  function connect() {
    const client = new Client({ name: "halfcheck-claude-code", version: "1.0.0" });
    const transport = new StreamableHTTPClientTransport(endpoint, {
      requestInit: { headers: { Authorization: `Bearer ${apiKey}` } },
      fetch: withoutServerStream(fetch),
    });
    return { client, ready: client.connect(transport) };
  }

  async function disconnect() {
    const closing = connection;
    connection = null;
    await closing?.client.close().catch(() => undefined);
  }

  const withoutKey = (error: unknown) => {
    const message = (error instanceof Error ? error.message : String(error)).replaceAll(apiKey, "[key]");
    return error instanceof BoardRefusal ? new BoardRefusal(message) : new Error(message);
  };

  async function callTool(name: string, args: Record<string, unknown>): Promise<unknown> {
    connection ??= connect();
    const { client, ready } = connection;
    await ready;
    const { content, isError } = toolAnswerSchema.parse(await client.callTool({ name, arguments: args }));
    if (isError) {
      const refusal = refusalSchema.safeParse(parsedJson(content[0].text));
      throw new BoardRefusal(refusal.success ? refusal.data.error : content[0].text);
    }
    return parsedJson(content[0].text);
  }

  async function call(name: string, args: Record<string, unknown>): Promise<unknown> {
    try {
      return await withinTime(timeoutMs, callTool(name, args));
    } catch (error) {
      await disconnect();
      throw withoutKey(error);
    }
  }

  return {
    async peekMessages(named) {
      const waiting = waitingMessagesSchema.parse(await call("get_session_messages", { ...named, peek: true }));
      if (waiting.session) projectOfSession.set(waiting.session.id, waiting.session.project);
      return waiting;
    },
    async markRead(sessionId, throughSeq) {
      await call("mark_session_read", { projectSlug: projectOfSession.get(sessionId), sessionId, throughSeq });
    },
  };
}

function parsedJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
