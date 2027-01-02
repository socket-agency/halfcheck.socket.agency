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
    name: `Build search ${stamp()}`,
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

const card = (page: Page, title: string) => page.getByRole("button", { name: new RegExp(`^${title}`) });

test("a card names the session that works on its task, in every view, until the session ends", async ({ ownerPage }) => {
  const session = await startSession();
  const title = `In a session ${stamp()}`;
  await storeTask(title, session.id);

  await ownerPage.goto(BOARD);
  await expect(card(ownerPage, title)).toContainText(session.name);
  await expect(card(ownerPage, title)).toContainText("Session running");
  const views = ownerPage.getByRole("radiogroup", { name: "View of the board" }).getByRole("radio");
  for (const view of await views.allTextContents()) {
    await views.filter({ hasText: view }).click();
    await expect(card(ownerPage, title)).toContainText(session.name);
  }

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
