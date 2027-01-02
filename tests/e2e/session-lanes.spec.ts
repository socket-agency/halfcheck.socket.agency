import type { Page } from "@playwright/test";
import { connectAgent, type Agent } from "./agent";
import { expect, test } from "./fixtures";
import { dragTo, stamp } from "./helpers";

const PROJECT_SLUG = "website-redesign";
const BOARD = `/acme/${PROJECT_SLUG}`;
const API = `/api${BOARD}`;
const WIDE = { width: 2100, height: 1000 };
const NO_SESSION_LANE = "No running session";

interface Named {
  id: string;
  name: string;
}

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

async function startSession(name: string): Promise<Named> {
  const { started } = await agent.call<{ started: Named }>("start_session", { projectSlug: PROJECT_SLUG, name: `${name} ${stamp()}` });
  startedSessionIds.push(started.id);
  return started;
}

const endSession = (sessionId: string) => agent.call("end_session", { projectSlug: PROJECT_SLUG, sessionId });

async function storeTask(title: string, sessionId?: string): Promise<string> {
  const { created } = await agent.call<{ created: { id: string } }>("create_task", { projectSlug: PROJECT_SLUG, title, sessionId, status: "todo" });
  addedTaskIds.push(created.id);
  return created.id;
}

const storedTask = async (page: Page, id: string) => (await (await page.request.get(`${API}/tasks/${id}`)).json()).task;
const viewSwitch = (page: Page) => page.getByRole("radiogroup", { name: "View of the board" });
const viewButton = (page: Page, name: string) => viewSwitch(page).getByRole("radio", { name });
const lane = (page: Page, name: string) => page.getByRole("region", { name });
const cell = (page: Page, status: string, name: string) => page.getByRole("group", { name: `${status}, ${name}` });
const card = (page: Page, title: string) => page.getByRole("button", { name: new RegExp(`^${title}`) });

async function openBySession(page: Page) {
  await page.goto(BOARD);
  await viewButton(page, "By session").click();
  await expect(viewButton(page, "By session")).toBeChecked();
}

test("the view by session is offered while a session has not ended, and the choice survives", async ({ ownerPage, clientPage }) => {
  await ownerPage.goto(BOARD);
  await expect(viewSwitch(ownerPage)).toBeVisible();
  await expect(viewButton(ownerPage, "By session")).toHaveCount(0);

  const session = await startSession("Search");
  await viewButton(ownerPage, "By session").click();
  await expect(lane(ownerPage, session.name)).toBeVisible();
  await clientPage.goto(BOARD);
  await expect(viewSwitch(clientPage)).toBeVisible();
  await expect(viewButton(clientPage, "By session")).toHaveCount(0);

  await endSession(session.id);
  await expect(viewButton(ownerPage, "Columns")).toBeChecked();
  const next = await startSession("Login");
  await expect(viewButton(ownerPage, "By session")).toBeChecked();
  await expect(lane(ownerPage, next.name)).toBeVisible();
});

test("each session has a lane that says its state, and every other task is in the last lane", async ({ ownerPage }) => {
  const [running, ended] = [await startSession("Search"), await startSession("Old")];
  const [inside, before, loose] = [`Inside ${stamp()}`, `Before ${stamp()}`, `Loose ${stamp()}`];
  await storeTask(inside, running.id);
  await storeTask(before, ended.id);
  await storeTask(loose);
  await endSession(ended.id);

  await openBySession(ownerPage);
  await expect(lane(ownerPage, running.name).getByRole("heading", { level: 2 })).toContainText("Running");
  await expect(lane(ownerPage, running.name).getByRole("button", { name: new RegExp(`^${inside}`) })).toBeVisible();
  await expect(card(ownerPage, inside)).not.toContainText(running.name);
  await expect(lane(ownerPage, ended.name)).toHaveCount(0);
  for (const title of [before, loose]) {
    await expect(lane(ownerPage, NO_SESSION_LANE).getByRole("button", { name: new RegExp(`^${title}`) })).toBeVisible();
  }
});

test("a drag changes the status and keeps the session", async ({ ownerPage }) => {
  await ownerPage.setViewportSize(WIDE);
  const session = await startSession("Search");
  const title = `Dragged ${stamp()}`;
  const taskId = await storeTask(title, session.id);
  await openBySession(ownerPage);
  await dragTo(ownerPage, card(ownerPage, title), cell(ownerPage, "In Progress", session.name));
  await expect(cell(ownerPage, "In Progress", session.name).getByRole("button", { name: new RegExp(`^${title}`) })).toBeVisible();
  expect(await storedTask(ownerPage, taskId)).toMatchObject({ status: "in_progress", sessionId: session.id });
});

test("a new task in a session's lane does not join the session", async ({ ownerPage }) => {
  const session = await startSession("Search");
  const title = `By a person ${stamp()}`;
  await openBySession(ownerPage);
  await ownerPage.getByRole("button", { name: `New task in To Do, ${session.name}` }).click();
  await ownerPage.keyboard.type(title);
  await ownerPage.keyboard.press("Shift+Enter");
  await expect(lane(ownerPage, NO_SESSION_LANE).getByRole("button", { name: new RegExp(`^${title}`) })).toBeVisible();
  const { tasks } = await (await ownerPage.request.get(`${API}/tasks`)).json();
  const stored = tasks.find((task: { title: string }) => task.title === title);
  addedTaskIds.push(stored.id);
  expect(stored.sessionId).toBeNull();
});

test("a collapsed session stays collapsed after a reload", async ({ ownerPage }) => {
  const session = await startSession("Search");
  await openBySession(ownerPage);
  const toggle = lane(ownerPage, session.name).getByRole("heading", { level: 2 }).getByRole("button");
  await toggle.click();
  await ownerPage.reload();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
});
