import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as events, maxDuration } from "@/app/api/[agencySlug]/events/route";
import { changeFeed } from "@/lib/change-feed";
import { HEARTBEAT_MS, STREAM_LIFETIME_MS } from "@/lib/change-stream";
import { SILENCE_MS } from "@/lib/live-connection";
import { addProjectMember, removeProjectMember } from "@/lib/data/members";
import { updateProject } from "@/lib/data/projects";
import { createTasks } from "@/lib/data/tasks";
import type { User } from "@/db/schema";
import { createTaskSchema } from "@/lib/schemas/task";
import { createProject, createWorkspace } from "../../helpers/factories";
import { jsonRequest } from "../../helpers/request";
import { cookieFor } from "../../helpers/session";

type Workspace = Awaited<ReturnType<typeof createWorkspace>>;

const params = (ws: Workspace) => ({ params: Promise.resolve({ agencySlug: ws.agency.slug }) });
const everyone = { kind: "structure" as const, projectId: null, userId: null };
const open: AbortController[] = [];

async function connect(ws: Workspace, user: User) {
  const connection = new AbortController();
  open.push(connection);
  const request = new Request(jsonRequest("/x", { cookie: await cookieFor(user) }), { signal: connection.signal });
  const response = await events(request, params(ws));
  const seen = { text: "", ended: false };
  const reading = (async () => {
    const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
    for (let part = await reader.read(); !part.done; part = await reader.read()) seen.text += part.value;
    seen.ended = true;
  })();
  const ticks = () => [...seen.text.matchAll(/^event: changed\ndata: (.*)$/gm)].map(([, data]) => JSON.parse(data).projectId);
  return { response, seen, reading, ticks, hangUp: () => connection.abort() };
}

const addTask = (projectId: string, actorId: string) =>
  createTasks(projectId, [{ ...createTaskSchema.parse({ title: "New" }), place: "top" }], actorId, "person");

afterEach(() => {
  for (const connection of open.splice(0)) connection.abort();
});

describe("GET /api/[agencySlug]/events", () => {
  it("tells agency staff about a change in any project, by id only", async () => {
    const ws = await createWorkspace();
    const other = await createProject(ws.agency.id);
    const { response, seen, ticks } = await connect(ws, ws.member);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/event-stream");
    expect(response.headers.get("cache-control")).toContain("no-transform");
    await addTask(other.id, ws.owner.id);
    await vi.waitFor(() => expect(ticks()).toEqual([other.id]));
    expect(seen.text).toContain(`event: changed\ndata: {"kind":"task","projectId":"${other.id}"}\n\n`);
  });

  it("never names a project that the caller may not see", async () => {
    const ws = await createWorkspace();
    const hidden = await createProject(ws.agency.id);
    const { seen, ticks } = await connect(ws, ws.client);
    await addTask(hidden.id, ws.owner.id);
    await vi.waitFor(() => expect(changeFeed.publish).toHaveBeenCalledTimes(1));
    await addTask(ws.project.id, ws.owner.id);
    await vi.waitFor(() => expect(ticks()).toEqual([ws.project.id]));
    expect(seen.text).not.toContain(hidden.id);
  });

  it("says whether a task or the structure of the agency changed", async () => {
    const ws = await createWorkspace();
    const { seen } = await connect(ws, ws.client);
    await updateProject(ws.project.id, { name: "Renamed" });
    await vi.waitFor(() => expect(seen.text).toContain(`data: {"kind":"structure","projectId":"${ws.project.id}"}\n\n`));
  });

  it("does not hear about another agency", async () => {
    const ws = await createWorkspace();
    const elsewhere = await createWorkspace();
    const { ticks } = await connect(ws, ws.owner);
    await addTask(elsewhere.project.id, elsewhere.owner.id);
    await vi.waitFor(() => expect(changeFeed.publish).toHaveBeenCalledTimes(1));
    await addTask(ws.project.id, ws.owner.id);
    await vi.waitFor(() => expect(ticks()).toEqual([ws.project.id]));
  });

  it("tells everyone about a change of the agency itself", async () => {
    const ws = await createWorkspace();
    const { ticks } = await connect(ws, ws.client);
    await changeFeed.publish(ws.agency.id, everyone);
    await vi.waitFor(() => expect(ticks()).toEqual([null]));
  });

  it("ends when the access of the caller changes, so that the next connection checks it again", async () => {
    const ws = await createWorkspace();
    const second = await createProject(ws.agency.id);
    const before = await connect(ws, ws.client);
    const bystander = await connect(ws, ws.member);
    await addProjectMember(second.id, { email: ws.client.email, role: "client" });
    await before.reading;
    expect(before.ticks()).toEqual([]);
    expect(bystander.seen.ended).toBe(false);
    expect(bystander.ticks()).toEqual([]);

    const after = await connect(ws, ws.client);
    await addTask(second.id, ws.owner.id);
    await vi.waitFor(() => expect(after.ticks()).toEqual([second.id]));

    await removeProjectMember(second.id, ws.client.id);
    await after.reading;
    await removeProjectMember(ws.project.id, ws.client.id);
    const refused = await events(jsonRequest("/x", { cookie: await cookieFor(ws.client) }), params(ws));
    expect(refused.status).toBe(404);
  });

  it("does not miss a change that arrives while the access is being read", async () => {
    const ws = await createWorkspace();
    vi.mocked(changeFeed.subscribe).mockImplementationOnce(async (_, onChange) => {
      onChange({ kind: "task", projectId: ws.project.id, userId: null });
      return () => undefined;
    });
    const { ticks } = await connect(ws, ws.client);
    await vi.waitFor(() => expect(ticks()).toEqual([ws.project.id]));
  });

  it("refuses strangers and people who are not signed in", async () => {
    const ws = await createWorkspace();
    expect((await events(jsonRequest("/x"), params(ws))).status).toBe(401);
    expect((await events(jsonRequest("/x", { cookie: await cookieFor(ws.outsider) }), params(ws))).status).toBe(404);
    expect(changeFeed.subscribe).not.toHaveBeenCalled();
  });

  it("answers 503 when the feed cannot be reached", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const ws = await createWorkspace();
    vi.mocked(changeFeed.subscribe).mockRejectedValueOnce(new Error("down"));
    expect((await events(jsonRequest("/x", { cookie: await cookieFor(ws.owner) }), params(ws))).status).toBe(503);
    log.mockRestore();
  });

  it.each([
    ["while the stream is open", false],
    ["while the access is being read", true],
  ])("ends when the feed is lost %s, so that the browser connects again", async (_, early) => {
    const log = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const ws = await createWorkspace();
    let lose: (reason: Error) => void = () => undefined;
    vi.mocked(changeFeed.subscribe).mockImplementationOnce(async (_agencyId, _onChange, onLost) => {
      lose = onLost;
      if (early) lose(new Error("closed"));
      return () => undefined;
    });
    const { seen, reading } = await connect(ws, ws.client);
    if (!early) {
      expect(seen.ended).toBe(false);
      lose(new Error("closed"));
    }
    await vi.waitFor(() => expect(seen.ended).toBe(true));
    await reading;
    expect(log).toHaveBeenCalledTimes(1);
    log.mockRestore();
  });

  describe("its connection to the feed", () => {
    const unsubscribe = vi.fn();
    let ws: Workspace;

    beforeEach(async () => {
      ws = await createWorkspace();
      vi.mocked(changeFeed.subscribe).mockResolvedValueOnce(unsubscribe);
    });

    afterEach(() => void vi.useRealTimers());

    it("is closed when the browser hangs up", async () => {
      const { hangUp, reading } = await connect(ws, ws.owner);
      expect(unsubscribe).not.toHaveBeenCalled();
      hangUp();
      await reading;
      expect(unsubscribe).toHaveBeenCalledTimes(1);
    });

    it("is closed when the response is cancelled", async () => {
      const response = await events(jsonRequest("/x", { cookie: await cookieFor(ws.owner) }), params(ws));
      await response.body!.cancel();
      expect(unsubscribe).toHaveBeenCalledTimes(1);
    });

    it("is kept alive by pings that the browser can see and ends before the time limit of the function", async () => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
      const { seen, reading } = await connect(ws, ws.owner);
      await vi.advanceTimersByTimeAsync(3 * HEARTBEAT_MS);
      expect(seen.text.match(/^event: ping\ndata: \{\}\n\n/gm)).toHaveLength(3);
      expect(2 * HEARTBEAT_MS).toBeLessThan(SILENCE_MS);
      await vi.advanceTimersByTimeAsync(STREAM_LIFETIME_MS);
      await reading;
      expect(unsubscribe).toHaveBeenCalledTimes(1);
      expect(STREAM_LIFETIME_MS).toBeLessThan(maxDuration * 1000);
    });
  });
});
