import { hostname } from "node:os";
import { text } from "node:stream/consumers";
import { z } from "zod";
import { readConfig, type BoardConfig, type ProgramStart } from "./config";
import { createHalfcheckClient, type HalfcheckClient, type WaitingMessages } from "./halfcheck-client";
import { hookOutput, lastShownSeq } from "./messages";

const TIMEOUT_MS = 3000;

const hookInputSchema = z.object({
  session_id: z.string().min(1),
  cwd: z.string(),
  hook_event_name: z.string(),
  source: z.string().optional(),
  stop_hook_active: z.boolean().optional(),
});

interface HookParts extends ProgramStart {
  readInput: () => Promise<string>;
  host: string;
  connect: (config: BoardConfig) => HalfcheckClient;
  write: (output: string) => Promise<void>;
}

const NOTHING_WAITS: WaitingMessages = { session: null, messages: [] };

function connectWhenConfigured({ connect, ...start }: HookParts): HalfcheckClient | null {
  try {
    const config = readConfig(start);
    return config && connect(config);
  } catch {
    return null;
  }
}

async function deliver(parts: HookParts): Promise<void> {
  const input = hookInputSchema.parse(JSON.parse(await parts.readInput()));
  if (input.stop_hook_active) return;
  const client = connectWhenConfigured(parts);
  const { session, messages: waiting } = (await client?.peekMessages({ claudeSessionId: input.session_id }).catch(() => null)) ?? NOTHING_WAITS;
  const messages = session?.mayMarkRead ? waiting : [];
  const output = hookOutput(
    input.hook_event_name,
    { sessionId: input.session_id, cwd: input.cwd, host: parts.host, source: input.source, stopHookActive: input.stop_hook_active, recorded: session },
    messages,
  );
  if (!output) return;
  await parts.write(JSON.stringify(output));
  const throughSeq = lastShownSeq(messages);
  if (client && session && throughSeq !== null) await client.markRead(session.id, throughSeq);
}

export async function runHook(parts: HookParts): Promise<void> {
  await deliver(parts).catch(() => undefined);
}

const writeToStdout = (output: string) =>
  new Promise<void>((resolve, reject) => {
    process.stdout.once("error", reject);
    process.stdout.write(output, (error) => (error ? reject(error) : resolve()));
  });

if (import.meta.main) {
  await runHook({
    readInput: () => text(process.stdin),
    env: process.env,
    args: process.argv.slice(2),
    directory: process.cwd(),
    host: hostname(),
    connect: (config) => createHalfcheckClient({ ...config, timeoutMs: TIMEOUT_MS }),
    write: writeToStdout,
  });
  process.exit(0);
}
