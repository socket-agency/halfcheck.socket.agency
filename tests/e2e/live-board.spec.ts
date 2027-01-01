import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { refusePush, stamp } from "./helpers";

const BOARD = "/acme/website-redesign";
const TASKS_API = `/api${BOARD}/tasks`;
const SEVERAL_FETCHES_MS = 12_000;
const PUSHED_WITHIN_MS = 2000;

const column = (page: Page, name: string) => page.getByRole("region", { name });
const cardIn = (page: Page, name: string, title: string) => column(page, name).getByRole("listitem").filter({ hasText: title });
const isTaskList = (url: URL) => url.pathname === TASKS_API;

async function createElsewhere(page: Page, title: string): Promise<string> {
  const response = await page.request.post(TASKS_API, { data: { title } });
  expect(response.ok()).toBe(true);
  return (await response.json()).task.id;
}

async function changeElsewhere(page: Page, taskId: string, data: Record<string, unknown>) {
  expect((await page.request.patch(`${TASKS_API}/${taskId}`, { data })).ok()).toBe(true);
}

const nextTaskList = (page: Page) =>
  page.waitForResponse((response) => response.request().method() === "GET" && isTaskList(new URL(response.url())));

async function holdNextTaskList(page: Page) {
  let deliver = () => {};
  const released = new Promise<void>((resolve) => (deliver = resolve));
  let caught = () => {};
  const held = new Promise<void>((resolve) => (caught = resolve));
  await page.route(
    isTaskList,
    async (route) => {
      const answerFromNow = await route.fetch();
      caught();
      await released;
      await route.fulfill({ response: answerFromNow });
    },
    { times: 1 },
  );
  await createElsewhere(page, `Makes the board ask ${stamp()}`);
  return { held, deliver };
}

const cardBehindTheDialog = (page: Page, name: string, title: string) =>
  page.getByRole("region", { name, includeHidden: true }).getByRole("listitem", { includeHidden: true }).filter({ hasText: title });

async function openAndUpToDate(page: Page, address: string, answered: () => Promise<unknown>) {
  const upToDate = answered();
  await page.goto(address);
  await upToDate;
}

test("a change made elsewhere is pushed to the open board", async ({ ownerPage }) => {
  const title = `Pushed ${stamp()}`;
  await openAndUpToDate(ownerPage, BOARD, () => nextTaskList(ownerPage));
  const taskId = await createElsewhere(ownerPage, title);
  await expect(cardIn(ownerPage, "Backlog", title)).toBeVisible({ timeout: PUSHED_WITHIN_MS });
  await changeElsewhere(ownerPage, taskId, { status: "done" });
  await expect(cardIn(ownerPage, "Done", title)).toBeVisible({ timeout: PUSHED_WITHIN_MS });
});

test("the open board still follows when changes cannot be pushed", async ({ ownerPage }) => {
  await refusePush(ownerPage);
  const title = `Asked for ${stamp()}`;
  await ownerPage.goto(BOARD);
  await createElsewhere(ownerPage, title);
  await expect(cardIn(ownerPage, "Backlog", title)).toBeVisible({ timeout: SEVERAL_FETCHES_MS });
});

test("a task that is created elsewhere appears on the open board, and a half-typed new task stays", async ({ ownerPage }) => {
  const title = `From elsewhere ${stamp()}`;
  await ownerPage.goto(BOARD);
  await ownerPage.getByRole("button", { name: "New task", exact: true }).click();
  const newTitle = ownerPage.getByLabel("Task title");
  await newTitle.fill("Half-typed");

  const taskId = await createElsewhere(ownerPage, title);
  await expect(cardBehindTheDialog(ownerPage, "Backlog", title)).toBeVisible({ timeout: SEVERAL_FETCHES_MS });
  await changeElsewhere(ownerPage, taskId, { status: "todo" });
  await expect(cardBehindTheDialog(ownerPage, "To Do", title)).toBeVisible({ timeout: SEVERAL_FETCHES_MS });
  await expect(newTitle).toHaveValue("Half-typed");
  await expect(newTitle).toBeFocused();
});

test("a list that was asked for before a new task was added does not take the task away", async ({ ownerPage }) => {
  const title = `Not in the late answer ${stamp()}`;
  await ownerPage.goto(BOARD);
  const { held, deliver } = await holdNextTaskList(ownerPage);
  await held;
  await ownerPage.getByRole("button", { name: "New task", exact: true }).click();
  await ownerPage.getByLabel("Task title").fill(title);
  await ownerPage.keyboard.press("Enter");
  const description = ownerPage.getByRole("dialog").getByPlaceholder("What is this about? Markdown works.");
  await expect(description).toBeFocused();
  await ownerPage.keyboard.type("Half-written");

  const answered = nextTaskList(ownerPage);
  deliver();
  await (await answered).finished();
  const card = ownerPage.locator("[data-open-task]").filter({ hasText: title });
  const takenAway = await card.waitFor({ state: "detached", timeout: 1000 }).then(() => true, () => false);
  expect(takenAway).toBe(false);
  await expect(description).toHaveValue("Half-written");
  await expect(description).toBeFocused();
});

test("a card that is being dragged stays in the hand while its task changes elsewhere", async ({ ownerPage }) => {
  const title = `In the hand ${stamp()}`;
  const taskId = await createElsewhere(ownerPage, title);
  await ownerPage.goto(BOARD);
  const box = await cardIn(ownerPage, "Backlog", title).boundingBox();
  if (!box) throw new Error("The card is not visible");
  const start = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await ownerPage.mouse.move(start.x, start.y);
  await ownerPage.mouse.down();
  await ownerPage.mouse.move(start.x + 20, start.y + 20, { steps: 5 });

  await changeElsewhere(ownerPage, taskId, { status: "done" });
  await nextTaskList(ownerPage);
  await nextTaskList(ownerPage);
  await expect(cardIn(ownerPage, "Backlog", title)).toHaveCount(1);
  await expect(cardIn(ownerPage, "Done", title)).toHaveCount(0);

  await ownerPage.keyboard.press("Escape");
  await ownerPage.mouse.up();
  await expect(cardIn(ownerPage, "Done", title)).toHaveCount(1, { timeout: SEVERAL_FETCHES_MS });
});

test("a card that was just moved is not put back while the move is still being saved", async ({ ownerPage }) => {
  const title = `Slow save ${stamp()}`;
  const taskId = await createElsewhere(ownerPage, title);
  let save = () => {};
  const released = new Promise<void>((resolve) => (save = resolve));
  await ownerPage.route(`**${TASKS_API}/${taskId}`, async (route) => {
    await released;
    await route.continue();
  });
  await ownerPage.goto(BOARD);
  await cardIn(ownerPage, "Backlog", title).hover();
  await ownerPage.getByRole("button", { name: `Move ${title} to To Do` }).click();
  await expect(cardIn(ownerPage, "To Do", title)).toHaveCount(1);

  const asked = nextTaskList(ownerPage);
  await createElsewhere(ownerPage, `Makes the board ask ${stamp()}`);
  await asked;
  await nextTaskList(ownerPage);
  await expect(cardIn(ownerPage, "To Do", title)).toHaveCount(1);
  const askedAfterTheSave = nextTaskList(ownerPage);
  save();
  await expect(ownerPage.getByText("Moved to To Do")).toBeVisible();
  await askedAfterTheSave;
  await expect(cardIn(ownerPage, "To Do", title)).toHaveCount(1);
});

test("a list that was asked for before a move does not put the card back", async ({ ownerPage }) => {
  const title = `Late answer ${stamp()}`;
  await createElsewhere(ownerPage, title);
  await ownerPage.goto(BOARD);

  const { held, deliver } = await holdNextTaskList(ownerPage);
  await held;
  await cardIn(ownerPage, "Backlog", title).hover();
  await ownerPage.getByRole("button", { name: `Move ${title} to To Do` }).click();
  await expect(ownerPage.getByText("Moved to To Do")).toBeVisible();

  const answered = nextTaskList(ownerPage);
  deliver();
  await (await answered).finished();
  const putBack = await cardIn(ownerPage, "Backlog", title)
    .waitFor({ timeout: 1000 })
    .then(() => true, () => false);
  expect(putBack).toBe(false);
  await expect(cardIn(ownerPage, "To Do", title)).toHaveCount(1);
});

test("a task that is created elsewhere appears in the list of all tasks", async ({ ownerPage }) => {
  const title = `Listed from elsewhere ${stamp()}`;
  await ownerPage.goto("/acme/all-tasks");
  await expect(ownerPage.getByRole("heading", { name: "All tasks" })).toBeVisible();
  const taskId = await createElsewhere(ownerPage, title);
  const row = ownerPage.getByRole("row").filter({ hasText: title });
  await expect(row).toContainText("Backlog", { timeout: SEVERAL_FETCHES_MS });
  await changeElsewhere(ownerPage, taskId, { status: "done" });
  await expect(row).toContainText("Done", { timeout: SEVERAL_FETCHES_MS });
});

test("an open task follows changes from elsewhere, and keeps what is being typed", async ({ ownerPage }) => {
  const title = `Open while changing ${stamp()}`;
  const taskId = await createElsewhere(ownerPage, title);
  await ownerPage.goto(`${BOARD}/tasks/${taskId}`);
  const dialog = ownerPage.getByRole("dialog");
  await expect(dialog.getByRole("status")).toHaveCount(0);

  await dialog.getByRole("button", { name: "Add a description" }).click();
  const description = dialog.getByPlaceholder("What is this about? Markdown works.");
  await description.fill("My half-written description");
  const comment = dialog.getByLabel("Comment", { exact: true });
  await comment.fill("My half-written comment");

  await changeElsewhere(ownerPage, taskId, { title: `${title}, renamed`, description: "Written elsewhere", priority: "urgent" });
  const posted = await ownerPage.request.post(`${TASKS_API}/${taskId}/comments`, { data: { body: "A comment from elsewhere" } });
  expect(posted.ok()).toBe(true);

  await expect(dialog.getByRole("heading", { name: `${title}, renamed` })).toBeVisible({ timeout: SEVERAL_FETCHES_MS });
  await expect(dialog.getByLabel("Priority")).toContainText("Urgent");
  await expect(dialog.getByText("A comment from elsewhere")).toBeVisible({ timeout: SEVERAL_FETCHES_MS });
  await expect(dialog.getByText("renamed the task")).toBeVisible();
  await expect(description).toHaveValue("My half-written description");
  await expect(comment).toHaveValue("My half-written comment");
  await expect(comment).toBeFocused();
});

test("a half-typed due date survives a due date that is set elsewhere", async ({ ownerPage }) => {
  const taskId = await createElsewhere(ownerPage, `Two due dates ${stamp()}`);
  await ownerPage.goto(`${BOARD}/tasks/${taskId}`);
  const dialog = ownerPage.getByRole("dialog");
  const due = dialog.getByRole("group", { name: "Due date" });
  await due.getByLabel("Year").pressSequentially("2031");
  await changeElsewhere(ownerPage, taskId, { dueDate: "2030-02-03" });
  await expect(dialog.getByText(/set the due date to/)).toBeVisible({ timeout: SEVERAL_FETCHES_MS });
  await expect(due.getByLabel("Year")).toHaveValue("2031");

  await expect(due.getByRole("button", { name: "Clear due date" })).toBeVisible();
  await due.getByLabel("Month").press("Escape");
  await expect(due.getByLabel("Year")).toHaveValue("2030");
  await expect(due.getByLabel("Day")).toHaveValue("03");
});

test("a half-typed due date gives way to the date that was set elsewhere once the field is left", async ({ ownerPage }) => {
  const taskId = await createElsewhere(ownerPage, `Half a due date ${stamp()}`);
  await ownerPage.goto(`${BOARD}/tasks/${taskId}`);
  const dialog = ownerPage.getByRole("dialog");
  const due = dialog.getByRole("group", { name: "Due date" });
  await due.getByLabel("Year").pressSequentially("2031");
  await changeElsewhere(ownerPage, taskId, { dueDate: "2030-02-03" });
  await expect(dialog.getByText(/set the due date to/)).toBeVisible({ timeout: SEVERAL_FETCHES_MS });
  await expect(due.getByLabel("Year")).toHaveValue("2031");

  await dialog.getByLabel("Comment", { exact: true }).focus();
  await expect(due.getByLabel("Year")).toHaveValue("2030");
  await expect(due.getByLabel("Month")).toHaveValue("02");
  await expect(due.getByLabel("Day")).toHaveValue("03");
});

test("an open task that is deleted elsewhere says so", async ({ ownerPage }) => {
  const taskId = await createElsewhere(ownerPage, `Gone while open ${stamp()}`);
  await ownerPage.goto(`${BOARD}/tasks/${taskId}`);
  const dialog = ownerPage.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: "Delete task" })).toBeVisible();
  expect((await ownerPage.request.delete(`${TASKS_API}/${taskId}`)).ok()).toBe(true);
  await expect(dialog.getByRole("alert").filter({ hasText: "This task no longer exists." })).toBeVisible({ timeout: SEVERAL_FETCHES_MS });
});

const isAnswerOf = (page: Page, pathname: string) => () =>
  page.waitForResponse((response) => new URL(response.url()).pathname === pathname);

async function createProjectElsewhere(page: Page): Promise<string> {
  const name = `Made elsewhere ${stamp()}`;
  const made = await page.request.post("/api/acme/projects", { data: { name, slug: `made-${stamp()}` } });
  expect(made.ok()).toBe(true);
  return name;
}

test("a change made elsewhere is pushed to the dashboard", async ({ ownerPage }) => {
  await openAndUpToDate(ownerPage, "/acme", isAnswerOf(ownerPage, "/api/acme/dashboard"));
  const openTasks = ownerPage.getByText("Open tasks", { exact: true }).locator("..").getByText(/^\d+$/);
  const before = Number(await openTasks.innerText());
  await createElsewhere(ownerPage, `Counted from elsewhere ${stamp()}`);
  await expect(openTasks).toHaveText(String(before + 1), { timeout: PUSHED_WITHIN_MS + 1000 });
});

test("a project made elsewhere is pushed to the sidebar, and a half-typed project stays", async ({ ownerPage }) => {
  await openAndUpToDate(ownerPage, "/acme", isAnswerOf(ownerPage, "/api/acme/workspace"));
  await ownerPage.getByRole("main").getByRole("button", { name: "New project" }).click();
  const projectName = ownerPage.getByRole("dialog").getByLabel("Name");
  await projectName.fill("Half-typed");
  const name = await createProjectElsewhere(ownerPage);
  await expect(ownerPage.getByRole("complementary", { includeHidden: true }).getByText(name)).toBeVisible({ timeout: PUSHED_WITHIN_MS + 2000 });
  await expect(projectName).toHaveValue("Half-typed");
  await expect(projectName).toBeFocused();
});

test("a change of a task does not make the sidebar ask for the workspace again, a new project does", async ({ ownerPage }) => {
  await openAndUpToDate(ownerPage, BOARD, isAnswerOf(ownerPage, "/api/acme/workspace"));
  let asked = 0;
  ownerPage.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/acme/workspace") asked += 1;
  });
  const title = `Not in the sidebar ${stamp()}`;
  const taskId = await createElsewhere(ownerPage, title);
  await expect(cardIn(ownerPage, "Backlog", title)).toBeVisible({ timeout: PUSHED_WITHIN_MS });
  await changeElsewhere(ownerPage, taskId, { status: "done" });
  await expect(cardIn(ownerPage, "Done", title)).toBeVisible({ timeout: PUSHED_WITHIN_MS });
  await ownerPage.waitForTimeout(PUSHED_WITHIN_MS);
  expect(asked).toBe(0);
  await createProjectElsewhere(ownerPage);
  await expect.poll(() => asked).toBeGreaterThan(0);
});

test("new names made elsewhere are pushed to the board and to the list of all tasks", async ({ ownerPage }) => {
  const slug = `named-${stamp()}`;
  const { project } = await (await ownerPage.request.post("/api/acme/projects", { data: { name: `Old project ${slug}`, slug } })).json();
  const repositories = `/api/acme/${slug}/repositories`;
  const { repository } = await (await ownerPage.request.post(repositories, { data: { name: "Old repository" } })).json();
  const title = `Labelled ${stamp()}`;
  const made = await ownerPage.request.post(`/api/acme/${slug}/tasks`, { data: { title, repositoryId: repository.id } });
  expect(made.ok()).toBe(true);

  await ownerPage.goto(`/acme/${slug}`);
  await expect(cardIn(ownerPage, "Backlog", title)).toContainText("Old repository");
  expect((await ownerPage.request.patch(`${repositories}/${repository.id}`, { data: { name: "New repository" } })).ok()).toBe(true);
  await expect(cardIn(ownerPage, "Backlog", title)).toContainText("New repository", { timeout: PUSHED_WITHIN_MS + 2000 });

  await ownerPage.goto("/acme/all-tasks");
  const row = ownerPage.getByRole("row").filter({ hasText: title });
  await expect(row).toContainText(project.name);
  expect((await ownerPage.request.patch(`/api/acme/projects/${slug}`, { data: { name: `New project ${slug}` } })).ok()).toBe(true);
  await expect(row).toContainText(`New project ${slug}`, { timeout: PUSHED_WITHIN_MS + 2000 });
});
