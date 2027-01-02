import { describe, expect, it } from "vitest";
import { GET as listComments, POST as postComment } from "@/app/api/[agencySlug]/[projectSlug]/tasks/[id]/comments/route";
import { GET as listEvents } from "@/app/api/[agencySlug]/[projectSlug]/tasks/[id]/events/route";
import { addComment } from "@/lib/data/comments";
import { createTask, updateTask } from "@/lib/data/tasks";
import { createProject, createSession, createTask as seedTask, createWorkspace } from "../../helpers/factories";
import { jsonRequest } from "../../helpers/request";
import { cookieFor } from "../../helpers/session";

type Workspace = Awaited<ReturnType<typeof createWorkspace>>;
const taskParams = (ws: Workspace, id: string) => ({
  params: Promise.resolve({ agencySlug: ws.agency.slug, projectSlug: ws.project.slug, id }),
});

describe("GET /api/[agencySlug]/[projectSlug]/tasks/[id]/comments", () => {
  it("lists comments oldest first with the author's team", async () => {
    const ws = await createWorkspace();
    const task = await seedTask(ws.project.id);
    await addComment(task.id, ws.client.id, "First", "person");
    await addComment(task.id, ws.member.id, "Second", "person");

    const response = await listComments(jsonRequest("/x", { cookie: await cookieFor(ws.client) }), taskParams(ws, task.id));
    expect(response.status).toBe(200);
    const { comments } = await response.json();
    expect(comments.map((c: { body: string; authorName: string; authorTeam: string }) => [c.body, c.authorName, c.authorTeam])).toEqual([
      ["First", "Client", "client"],
      ["Second", "Member", "agency"],
    ]);
  });

  it("hides tasks the caller cannot reach", async () => {
    const ws = await createWorkspace();
    const task = await seedTask(ws.project.id);
    const foreign = await seedTask((await createProject(ws.agency.id)).id);
    const cookie = await cookieFor(ws.owner);

    expect((await listComments(jsonRequest("/x", { cookie }), taskParams(ws, "nope"))).status).toBe(400);
    expect((await listComments(jsonRequest("/x", { cookie }), taskParams(ws, foreign.id))).status).toBe(404);
    expect((await listComments(jsonRequest("/x", { cookie: await cookieFor(ws.outsider) }), taskParams(ws, task.id))).status).toBe(404);
  });
});

describe("POST /api/[agencySlug]/[projectSlug]/tasks/[id]/comments", () => {
  it("lets any project member comment and records it in the activity log", async () => {
    const ws = await createWorkspace();
    const task = await seedTask(ws.project.id);
    const cookie = await cookieFor(ws.client);

    const response = await postComment(jsonRequest("/x", { method: "POST", cookie, body: { body: "  Looks good  " } }), taskParams(ws, task.id));
    expect(response.status).toBe(201);
    const { comment } = await response.json();
    expect(comment).toMatchObject({ taskId: task.id, body: "Looks good", authorId: ws.client.id, authorName: "Client", authorTeam: "client" });

    const events = await (await listEvents(jsonRequest("/x", { cookie }), taskParams(ws, task.id))).json();
    expect(events.events.map((e: { type: string }) => e.type)).toEqual(["comment_added"]);
    expect(events.events[0]).toMatchObject({ actorId: ws.client.id, actorName: "Client", actorTeam: "client", metadata: { commentId: comment.id } });
  });

  it("rejects empty bodies, bad JSON and strangers", async () => {
    const ws = await createWorkspace();
    const task = await seedTask(ws.project.id);
    const cookie = await cookieFor(ws.member);

    expect((await postComment(jsonRequest("/x", { method: "POST", cookie, body: { body: "   " } }), taskParams(ws, task.id))).status).toBe(400);
    expect((await postComment(jsonRequest("/x", { method: "POST", cookie, body: { body: "x".repeat(5001) } }), taskParams(ws, task.id))).status).toBe(400);
    const broken = new Request("http://localhost/x", { method: "POST", headers: { cookie, "content-type": "application/json" }, body: "{" });
    expect((await postComment(broken, taskParams(ws, task.id))).status).toBe(400);
    expect((await postComment(jsonRequest("/x", { method: "POST", cookie: await cookieFor(ws.outsider), body: { body: "hi" } }), taskParams(ws, task.id))).status).toBe(404);
  });
});

describe("the place of a comment in the order of all comments", () => {
  it("is told to everyone but a client, for a new and for a listed comment", async () => {
    const ws = await createWorkspace();
    const task = await seedTask(ws.project.id);
    const places = async (user: typeof ws.owner) => {
      const cookie = await cookieFor(user);
      const posted = await (await postComment(jsonRequest("/x", { method: "POST", cookie, body: { body: "Hi" } }), taskParams(ws, task.id))).json();
      const listed = await (await listComments(jsonRequest("/x", { cookie }), taskParams(ws, task.id))).json();
      return [posted.comment.seq, listed.comments.at(-1).seq];
    };
    const [posted, listed] = await places(ws.member);
    expect(posted).toEqual(expect.any(Number));
    expect(listed).toBe(posted);
    expect(await places(ws.client)).toEqual([null, null]);
  });
});

describe("who wrote a comment, over the REST routes", () => {
  it("is a person for a comment that is written in the app, and is told to everyone but a client", async () => {
    const ws = await createWorkspace();
    const task = await seedTask(ws.project.id);
    await addComment(task.id, ws.owner.id, "Built", "agent");
    const post = async (user: typeof ws.owner) => {
      const request = jsonRequest("/x", { method: "POST", cookie: await cookieFor(user), body: { body: "Looks good" } });
      return (await (await postComment(request, taskParams(ws, task.id))).json()).comment.createdVia;
    };
    const list = async (user: typeof ws.owner) =>
      (await (await listComments(jsonRequest("/x", { cookie: await cookieFor(user) }), taskParams(ws, task.id))).json()).comments.map(
        (comment: { createdVia: unknown }) => comment.createdVia,
      );

    expect([await post(ws.member), await post(ws.client)]).toEqual(["person", null]);
    expect(await list(ws.member)).toEqual(["agent", "person", "person"]);
    expect(await list(ws.client)).toEqual([null, null, null]);
  });
});

describe("GET /api/[agencySlug]/[projectSlug]/tasks/[id]/events", () => {
  it("returns the activity log in insertion order with team attribution", async () => {
    const ws = await createWorkspace();
    const task = await seedTask(ws.project.id);
    await addComment(task.id, ws.owner.id, "a", "person");
    await addComment(task.id, ws.client.id, "b", "person");

    const response = await listEvents(jsonRequest("/x", { cookie: await cookieFor(ws.member) }), taskParams(ws, task.id));
    expect(response.status).toBe(200);
    const { events } = await response.json();
    expect(events.map((e: { actorTeam: string }) => e.actorTeam)).toEqual(["agency", "client"]);
    expect(typeof events[0].createdAt).toBe("string");
  });

  it("keeps the Opus and Fable reviews out of the log that a client reads", async () => {
    const ws = await createWorkspace();
    const task = await seedTask(ws.project.id, { status: "in_review" });
    await updateTask(ws.project.id, task.id, { reviews: { fable: true } }, ws.owner.id, { reviewsBy: "agent" });
    await updateTask(ws.project.id, task.id, { reviews: { human: true } }, ws.owner.id, { reviewsBy: "person" });
    const reviewsIn = async (user: typeof ws.owner) => {
      const response = await listEvents(jsonRequest("/x", { cookie: await cookieFor(user) }), taskParams(ws, task.id));
      return ((await response.json()).events as Array<{ type: string; newValue: { review: string } }>)
        .filter((event) => event.type === "review_changed")
        .map((event) => event.newValue.review);
    };

    expect(await reviewsIn(ws.client)).toEqual(["human"]);
    expect(await reviewsIn(ws.member)).toEqual(["fable", "human"]);
  });

  it("does not tell a client that a human review was marked through an agent", async () => {
    const ws = await createWorkspace();
    const task = await seedTask(ws.project.id, { status: "in_review" });
    await updateTask(ws.project.id, task.id, { reviews: { human: true } }, ws.owner.id, { reviewsBy: "agent" });
    const humanReviewFor = async (user: typeof ws.owner) => {
      const response = await listEvents(jsonRequest("/x", { cookie: await cookieFor(user) }), taskParams(ws, task.id));
      return ((await response.json()).events as Array<{ type: string; metadata: unknown }>).find((event) => event.type === "review_changed");
    };

    expect((await humanReviewFor(ws.client))?.metadata).toBeNull();
    expect((await humanReviewFor(ws.member))?.metadata).toEqual({ via: "agent" });
  });

  it("keeps sessions out of the log that a client reads", async () => {
    const ws = await createWorkspace();
    const session = await createSession(ws.project.id, ws.owner.id, { name: "Build search", endedAt: new Date() });
    const task = await createTask(ws.project.id, { title: "Search", status: "todo", priority: "medium", sessionId: session.id }, ws.owner.id, "agent");
    await updateTask(ws.project.id, task.id, { sessionId: null }, ws.owner.id);
    const logFor = async (user: typeof ws.owner) =>
      (await (await listEvents(jsonRequest("/x", { cookie: await cookieFor(user) }), taskParams(ws, task.id))).json()).events as Array<{ type: string }>;

    const forClient = await logFor(ws.client);
    expect(forClient.map((event) => event.type)).toEqual(["task_created"]);
    expect(JSON.stringify(forClient)).not.toMatch(/session/i);
    expect((await logFor(ws.member)).at(-1)).toMatchObject({
      type: "session_changed",
      oldValue: session.id,
      newValue: null,
      sessionNames: { [session.id]: "Build search" },
    });
  });

  it("is not available for deleted tasks or to strangers", async () => {
    const ws = await createWorkspace();
    const gone = await seedTask(ws.project.id, { isDeleted: true });
    const task = await seedTask(ws.project.id);

    expect((await listEvents(jsonRequest("/x", { cookie: await cookieFor(ws.owner) }), taskParams(ws, gone.id))).status).toBe(404);
    expect((await listEvents(jsonRequest("/x", { cookie: await cookieFor(ws.outsider) }), taskParams(ws, task.id))).status).toBe(404);
  });
});
