import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { stamp } from "./helpers";

const BOARD = "/acme/website-redesign";
const TASKS_API = `/api${BOARD}/tasks`;
const SEVERAL_FETCHES_MS = 12_000;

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

test("a task that is created elsewhere appears on the open board, and a half-typed new task stays", async ({ ownerPage }) => {
  const title = `From elsewhere ${stamp()}`;
  await ownerPage.goto(BOARD);
  await ownerPage.getByRole("button", { name: "New task" }).click();
  const quickAdd = ownerPage.getByLabel("Task title");
  await quickAdd.fill("Half-typed");

  const taskId = await createElsewhere(ownerPage, title);
  await expect(cardIn(ownerPage, "Backlog", title)).toBeVisible({ timeout: SEVERAL_FETCHES_MS });
  await changeElsewhere(ownerPage, taskId, { status: "todo" });
  await expect(cardIn(ownerPage, "To Do", title)).toBeVisible({ timeout: SEVERAL_FETCHES_MS });
  await expect(quickAdd).toHaveValue("Half-typed");
  await expect(quickAdd).toBeFocused();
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

  await nextTaskList(ownerPage);
  await nextTaskList(ownerPage);
  await expect(cardIn(ownerPage, "To Do", title)).toHaveCount(1);
  save();
  await expect(ownerPage.getByText("Moved to To Do")).toBeVisible();
  await nextTaskList(ownerPage);
  await expect(cardIn(ownerPage, "To Do", title)).toHaveCount(1);
});

test("a list that was asked for before a move does not put the card back", async ({ ownerPage }) => {
  const title = `Late answer ${stamp()}`;
  await createElsewhere(ownerPage, title);
  await ownerPage.goto(BOARD);

  let deliver = () => {};
  const released = new Promise<void>((resolve) => (deliver = resolve));
  let caught = () => {};
  const held = new Promise<void>((resolve) => (caught = resolve));
  await ownerPage.route(
    isTaskList,
    async (route) => {
      const answerFromBeforeTheMove = await route.fetch();
      caught();
      await released;
      await route.fulfill({ response: answerFromBeforeTheMove });
    },
    { times: 1 },
  );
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
