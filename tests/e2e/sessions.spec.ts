import type { Page } from "@playwright/test";
import { connectAgent, type Agent } from "./agent";
import { expect, test } from "./fixtures";
import { stamp } from "./helpers";

const PROJECT_SLUG = "website-redesign";
const BOARD = `/acme/${PROJECT_SLUG}`;

let agent: Agent;
const startedSessionIds: string[] = [];
const addedTaskIds: string[] = [];

test.beforeEach(async ({ ownerPage, baseURL }) => {
  agent = await connectAgent(ownerPage, baseURL!);
});

test.afterEach(async () => {
  for (const taskId of addedTaskIds.splice(0)) await agent.call("delete_task", { taskId });
  for (const sessionId of startedSessionIds.splice(0)) await endSession(sessionId);
  await agent.leave();
});

async function startSession(place: { claudeSessionId?: string; directory?: string } = {}): Promise<{ id: string; name: string }> {
  const { started } = await agent.call<{ started: { id: string; name: string } }>("start_session", {
    projectSlug: PROJECT_SLUG,
    name: `Session ${startedSessionIds.length + 1} of ${stamp()}`,
    ...place,
  });
  startedSessionIds.push(started.id);
  return started;
}

const endSession = (sessionId: string) => agent.call("end_session", { projectSlug: PROJECT_SLUG, sessionId });

async function storeTask(title: string, sessionId?: string): Promise<{ id: string }> {
  const { created } = await agent.call<{ created: { id: string } }>("create_task", { projectSlug: PROJECT_SLUG, title, sessionId });
  addedTaskIds.push(created.id);
  return created;
}

const sessionsButton = (page: Page) => page.getByRole("button", { name: /^Sessions/ });
const sessionsPanel = (page: Page) => page.getByRole("dialog", { name: "Sessions" });
const sessionItem = (page: Page, name: string) => sessionsPanel(page).getByRole("listitem").filter({ hasText: name });
const card = (page: Page, title: string) => page.getByRole("button", { name: new RegExp(`^${title}`) });

test("a card names the session that works on its task, except in the view by session, until the session ends", async ({ ownerPage }) => {
  const session = await startSession();
  const title = `In a session ${stamp()}`;
  await storeTask(title, session.id);

  await ownerPage.goto(BOARD);
  await expect(card(ownerPage, title)).toContainText(session.name);
  await expect(card(ownerPage, title)).toContainText("Session running");
  const views = ownerPage.getByRole("radiogroup", { name: "View of the board" }).getByRole("radio");
  for (const view of await views.allTextContents()) {
    await views.filter({ hasText: view }).click();
    const named = expect(card(ownerPage, title));
    await (view === "By session" ? named.not.toContainText(session.name) : named.toContainText(session.name));
  }
  await views.filter({ hasText: "Columns" }).click();

  await endSession(session.id);
  await expect(card(ownerPage, title)).toBeVisible();
  await expect(card(ownerPage, title)).not.toContainText(session.name);
});

test("a client sees the card without its session", async ({ clientPage }) => {
  const session = await startSession();
  const title = `For the client ${stamp()}`;
  await storeTask(title, session.id);
  await clientPage.goto(BOARD);
  await expect(card(clientPage, title)).toBeVisible();
  await expect(card(clientPage, title)).not.toContainText(session.name);
});

test("the open task names its session, says its state and copies the command that resumes it", async ({ ownerPage }) => {
  const claudeSessionId = crypto.randomUUID();
  const session = await startSession({ claudeSessionId, directory: "/repos/my app" });
  const task = await storeTask(`Resumable ${stamp()}`, session.id);
  await ownerPage.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await ownerPage.goto(`${BOARD}/tasks/${task.id}`);

  const dialog = ownerPage.getByRole("dialog");
  await expect(dialog).toContainText(session.name);
  await expect(dialog.getByText("Running", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Copy resume command" }).click();
  await expect(ownerPage.getByText("Copied", { exact: true })).toBeVisible();
  expect(await ownerPage.evaluate(() => navigator.clipboard.readText())).toBe(`cd '/repos/my app' && claude --resume ${claudeSessionId}`);

  await endSession(session.id);
  await expect(dialog.getByText("Ended", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Copy resume command" })).toBeVisible();

  await ownerPage.reload();
  await expect(dialog).toContainText(session.name);
  await expect(dialog.getByText("Ended", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Copy resume command" })).toBeVisible();
});

test("the open task has no session row for a task without a session, and none for a client", async ({ ownerPage, clientPage }) => {
  const session = await startSession({ claudeSessionId: crypto.randomUUID() });
  const inSession = await storeTask(`Hidden session ${stamp()}`, session.id);
  const loose = await storeTask(`Loose ${stamp()}`);
  for (const [page, task] of [[ownerPage, loose], [clientPage, inSession]] as const) {
    await page.goto(`${BOARD}/tasks/${task.id}`);
    await expect(page.getByRole("dialog").getByRole("heading", { name: "Activity" })).toBeVisible();
    await expect(page.getByRole("dialog").getByText("Session", { exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Copy resume command" })).toHaveCount(0);
  }
});

test("a comment waits for the session until the session reads it, and the open task follows", async ({ ownerPage, clientPage }) => {
  const session = await startSession();
  const task = await storeTask(`Commented ${stamp()}`, session.id);
  await ownerPage.goto(`${BOARD}/tasks/${task.id}`);
  const dialog = ownerPage.getByRole("dialog");
  const field = dialog.getByRole("textbox", { name: "Comment" });
  await expect(field).toHaveAccessibleDescription("The session of this task gets your comment.");
  await field.fill("Too slow on a phone");
  await dialog.getByRole("button", { name: "Comment", exact: true }).click();
  const comment = dialog.getByRole("listitem").filter({ hasText: "Too slow on a phone" });
  await expect(comment).toContainText("Waiting for the session");

  await agent.call("get_session_messages", { projectSlug: PROJECT_SLUG, sessionId: session.id });
  await expect(comment).toContainText("Read by the session");
  await agent.call("add_comment", { taskId: task.id, body: "Faster now" });
  const answer = dialog.getByRole("listitem").filter({ hasText: "Faster now" });
  await expect(answer).toBeVisible();
  await expect(answer).not.toContainText("the session");

  await endSession(session.id);
  await expect(field).toHaveAccessibleDescription("The session of this task has ended. It gets your comment if it is still open on its computer, otherwise when it is resumed.");

  await clientPage.goto(`${BOARD}/tasks/${task.id}`);
  const seenByClient = clientPage.getByRole("dialog");
  await expect(seenByClient.getByText("Too slow on a phone")).toBeVisible();
  await expect(seenByClient).not.toContainText(/session/i);

  await seenByClient.getByRole("textbox", { name: "Comment" }).fill("Any news?");
  await seenByClient.getByRole("button", { name: "Comment", exact: true }).click();
  await expect(seenByClient.getByText("Any news?")).toBeVisible();
  await expect(seenByClient).not.toContainText(/session/i);
  await expect(dialog.getByRole("listitem").filter({ hasText: "Any news?" })).toContainText("Not sent to the session");
});

test("the activity log names the sessions when a task changes hands", async ({ ownerPage }) => {
  const [first, second] = [await startSession(), await startSession()];
  const task = await storeTask(`Handed over ${stamp()}`, first.id);
  await ownerPage.goto(`${BOARD}/tasks/${task.id}`);
  const dialog = ownerPage.getByRole("dialog");
  await expect(dialog).toContainText(first.name);
  await agent.call("update_task", { taskId: task.id, sessionId: second.id });
  await expect(dialog).toContainText(`changed the session from ${first.name} to ${second.name}`);
  await endSession(first.id);
  await ownerPage.reload();
  await expect(dialog).toContainText(`changed the session from ${first.name} to ${second.name}`);
});

test("the board lists its sessions, and the open list follows", async ({ ownerPage }) => {
  const session = await startSession({ claudeSessionId: crypto.randomUUID(), directory: "/repos/app" });
  const task = await storeTask(`Listed ${stamp()}`, session.id);
  await ownerPage.goto(BOARD);
  await sessionsButton(ownerPage).click();
  await expect(sessionsPanel(ownerPage)).toContainText("A session is one run of Claude Code");
  await expect(sessionItem(ownerPage, session.name)).toContainText("Running");
  await expect(sessionItem(ownerPage, session.name)).toContainText("1 task");
  await expect(ownerPage.getByRole("button", { name: `Copy resume command of ${session.name}` })).toBeVisible();

  const posted = await ownerPage.request.post(`/api/acme/${PROJECT_SLUG}/tasks/${task.id}/comments`, { data: { body: "Look again" } });
  expect(posted.ok()).toBe(true);
  await expect(sessionItem(ownerPage, session.name)).toContainText("1 comment waits");
  await endSession(session.id);
  await expect(sessionsPanel(ownerPage).getByRole("list", { name: "Ended sessions" })).toContainText(session.name);
});

test("a client has no list of sessions", async ({ clientPage }) => {
  await startSession();
  await clientPage.goto(BOARD);
  await expect(clientPage.getByRole("radiogroup", { name: "View of the board" })).toBeVisible();
  await expect(sessionsButton(clientPage)).toHaveCount(0);
});

test("a session in the list shows only its tasks on the board, also after it ended, until the filter is removed", async ({ ownerPage }) => {
  const session = await startSession();
  const [inside, outside] = [`Inside ${stamp()}`, `Outside ${stamp()}`];
  await storeTask(inside, session.id);
  await storeTask(outside);
  await ownerPage.goto(BOARD);
  await sessionsButton(ownerPage).click();
  await sessionItem(ownerPage, session.name).getByRole("button", { name: `Show the tasks of ${session.name}` }).click();
  await expect(sessionsPanel(ownerPage)).toHaveCount(0);
  await expect(ownerPage).toHaveURL(new RegExp(`sessionId=${session.id}`));
  await expect(card(ownerPage, inside)).toBeVisible();
  await expect(card(ownerPage, outside)).toHaveCount(0);

  await endSession(session.id);
  await ownerPage.reload();
  await expect(card(ownerPage, inside)).toBeVisible();
  await expect(card(ownerPage, outside)).toHaveCount(0);
  await expect(sessionsButton(ownerPage)).toBeVisible();
  await ownerPage.getByRole("button", { name: `Remove the filter: Session: ${session.name}` }).click();
  await expect(card(ownerPage, outside)).toBeVisible();
  await expect(ownerPage).not.toHaveURL(/sessionId/);
});

test("a board ignores a session that the project does not have", async ({ ownerPage }) => {
  const title = `Still shown ${stamp()}`;
  await storeTask(title);
  await ownerPage.goto(`${BOARD}?sessionId=${crypto.randomUUID()}`);
  await expect(card(ownerPage, title)).toBeVisible();
  await expect(ownerPage.getByRole("button", { name: /^Remove the filter/ })).toHaveCount(0);
});

test("a new task on a board that shows one session does not join the session", async ({ ownerPage }) => {
  const session = await startSession();
  await storeTask(`Inside ${stamp()}`, session.id);
  await ownerPage.goto(`${BOARD}?sessionId=${session.id}`);
  await ownerPage.getByRole("button", { name: "New task", exact: true }).click();
  const title = `By a person ${stamp()}`;
  await ownerPage.getByLabel("Task title").fill(title);
  await ownerPage.keyboard.press("Enter");
  await expect(ownerPage).toHaveURL(/\/tasks\//);
  const taskId = new URL(ownerPage.url()).pathname.split("/").at(-1)!;
  addedTaskIds.push(taskId);
  const { task } = await (await ownerPage.request.get(`/api/acme/${PROJECT_SLUG}/tasks/${taskId}`)).json();
  expect(task).toMatchObject({ title, sessionId: null });
});

test("a person ends a session in the list, after a question that reads Escape as Keep", async ({ ownerPage }) => {
  const session = await startSession();
  const title = `Kept ${stamp()}`;
  await storeTask(title, session.id);
  await ownerPage.goto(BOARD);
  await sessionsButton(ownerPage).click();
  const item = sessionItem(ownerPage, session.name);
  const end = item.getByRole("button", { name: `End session ${session.name}` });
  await end.click();
  await expect(item).toContainText("It still gets new comments if it is open on its computer, otherwise when it is resumed.");
  await expect(item.getByRole("button", { name: "Keep" })).toBeFocused();
  await ownerPage.keyboard.press("Escape");
  await expect(end).toBeFocused();

  await end.click();
  await item.getByRole("button", { name: "End", exact: true }).click();
  const ended = sessionsPanel(ownerPage).getByRole("list", { name: "Ended sessions" }).getByRole("listitem").filter({ hasText: session.name });
  await expect(ended).toContainText("1 task");
  await expect(ended.getByRole("button", { name: `Show the tasks of ${session.name}` })).toBeFocused();
  await expect(ended.getByRole("button", { name: /^End session/ })).toHaveCount(0);
  await expect(card(ownerPage, title)).not.toContainText(session.name);
});
