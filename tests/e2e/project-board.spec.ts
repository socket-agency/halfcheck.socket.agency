import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { dragTo, stamp } from "./helpers";

const BOARD = "/acme/website-redesign";

const DESCRIPTION_PLACEHOLDER = "What is this about? Markdown works.";

test("closing a task keeps the description that was being typed", async ({ ownerPage }) => {
  const title = `Closed early ${stamp()}`;
  await ownerPage.goto(BOARD);
  await ownerPage.getByRole("button", { name: "New task", exact: true }).click();
  await ownerPage.getByLabel("Task title").fill(title);
  await ownerPage.keyboard.press("Enter");

  const dialog = ownerPage.getByRole("dialog");
  await expect(dialog.getByPlaceholder(DESCRIPTION_PLACEHOLDER)).toBeFocused();
  await ownerPage.keyboard.type("Typed and then closed");
  await dialog.locator("[data-slot=dialog-close]").first().click();
  await expect(dialog).toHaveCount(0);

  await ownerPage.getByRole("region", { name: "Backlog" }).getByRole("button", { name: new RegExp(`^${title}`) }).click();
  await expect(dialog).toContainText("Typed and then closed");
});

test("a new task opens by itself with the description ready to type", async ({ ownerPage }) => {
  const title = `Quick task ${stamp()}`;
  await ownerPage.goto(BOARD);
  await ownerPage.getByRole("button", { name: "New task", exact: true }).click();
  await ownerPage.getByLabel("Task title").fill(title);
  await ownerPage.keyboard.press("Enter");

  const dialog = ownerPage.getByRole("dialog");
  const description = dialog.getByPlaceholder(DESCRIPTION_PLACEHOLDER);
  await expect(dialog.getByRole("heading", { name: title })).toBeVisible();
  await expect(ownerPage).toHaveURL(/\/acme\/website-redesign\/tasks\/[0-9a-f-]{36}$/);
  await expect(description).toBeFocused();
  await ownerPage.keyboard.type("Typed straight away");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(description).toHaveCount(0);
  await expect(dialog).toContainText("Typed straight away");

  await ownerPage.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(ownerPage).toHaveURL(/\/acme\/website-redesign$/);
  const card = ownerPage.getByRole("region", { name: "Backlog" }).getByRole("button", { name: new RegExp(`^${title}`) });
  await expect(card).toBeVisible();
  await expect(card).toBeFocused();
});

test("a task that is opened again after it was created does not start in the description", async ({ ownerPage }) => {
  const title = `Opened again ${stamp()}`;
  await createAndClose(ownerPage, title);
  const dialog = ownerPage.getByRole("dialog");
  const readOnlyDescription = dialog.getByRole("button", { name: "Add a description" });

  await ownerPage.goBack();
  await expect(readOnlyDescription).toBeVisible();
  await ownerPage.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);

  await ownerPage.getByRole("button", { name: new RegExp(`^${title}`) }).click();
  await expect(readOnlyDescription).toBeVisible();
});

test("a new task does not pull back a person who left the board before it was saved", async ({ ownerPage }) => {
  let save = () => {};
  const released = new Promise<void>((resolve) => (save = resolve));
  await ownerPage.goto(BOARD);
  await ownerPage.route(`**/api${BOARD}/tasks`, async (route) => {
    if (route.request().method() === "POST") await released;
    await route.continue();
  });
  await ownerPage.getByRole("button", { name: "New task", exact: true }).click();
  await ownerPage.getByLabel("Task title").fill(`Left behind ${stamp()}`);
  await ownerPage.keyboard.press("Enter");
  await ownerPage.keyboard.press("Escape");
  await expect(ownerPage.getByRole("dialog")).toHaveCount(0);
  await ownerPage.getByRole("navigation", { name: "Agency" }).getByRole("link", { name: "All tasks" }).click();
  await expect(ownerPage.getByRole("heading", { name: "All tasks" })).toBeVisible();

  save();
  await expect(ownerPage.getByText("Task added")).toBeVisible();
  await expect(ownerPage).toHaveURL(/\/acme\/all-tasks$/);
});

test("dragging within and across columns persists after a reload", async ({ ownerPage }) => {
  await ownerPage.goto(BOARD);
  const backlog = ownerPage.getByRole("region", { name: "Backlog" });
  const items = backlog.getByRole("listitem");
  const first = (await items.first().textContent()) ?? "";
  const count = await items.count();
  await expect(items.first().getByRole("button", { name: /^Drag .+/ })).toHaveCount(1);
  await dragTo(ownerPage, items.first(), items.nth(count - 1), { y: 20 });
  await expect(items.last()).toContainText(first.slice(0, 20));
  await ownerPage.reload();
  await expect(backlog.getByRole("listitem").last()).toContainText(first.slice(0, 20));

  const moving = backlog.getByRole("listitem").first();
  const movingTitle = (await moving.textContent()) ?? "";
  const done = ownerPage.getByRole("region", { name: "Done" });
  await dragTo(ownerPage, moving, done.getByRole("list"), { y: 40 });
  await expect(done).toContainText(movingTitle.slice(0, 20));
  await ownerPage.reload();
  await expect(ownerPage.getByRole("region", { name: "Done" })).toContainText(movingTitle.slice(0, 20));
});

test("filters narrow the board without disturbing hidden tasks, and live in the URL", async ({ ownerPage }) => {
  await ownerPage.goto(`${BOARD}?search=homepage`);
  await expect(ownerPage.getByText(/^1 of \d+ tasks$/)).toBeVisible();
  const todo = ownerPage.getByRole("region", { name: "To Do" });
  await expect(todo.getByRole("listitem")).toHaveCount(1);

  const card = todo.getByRole("listitem").first();
  const inProgress = ownerPage.getByRole("region", { name: "In Progress" });
  await dragTo(ownerPage, card, inProgress.getByRole("list"), { y: 40 });
  await expect(inProgress).toContainText("Design homepage hero section");

  await ownerPage.getByRole("button", { name: "Clear" }).click();
  await expect(ownerPage).not.toHaveURL(/search=/);
  await expect(todo).toContainText("Decide on brand colors");
  await expect(inProgress).toContainText("Design homepage hero section");

  const filterBar = ownerPage.getByRole("group", { name: "Filter tasks" });
  await filterBar.getByRole("button", { name: /^Priority/ }).click();
  await ownerPage.getByRole("menuitemcheckbox", { name: "High" }).click();
  await expect(ownerPage).toHaveURL(/priority=high/);
  await ownerPage.reload();
  await expect(filterBar.getByRole("button", { name: /^Priority/ })).toContainText("1");
});

test("a task deep link opens its dialog, the wrong project is a 404, and legacy links redirect", async ({ ownerPage }) => {
  await ownerPage.goto(BOARD);
  await ownerPage.getByRole("button", { name: /^Build REST API for tasks/ }).click();
  await expect(ownerPage).toHaveURL(/\/acme\/website-redesign\/tasks\/[0-9a-f-]{36}$/);
  const dialog = ownerPage.getByRole("dialog");
  await expect(dialog).toContainText("Build REST API for tasks");
  const taskId = ownerPage.url().split("/").pop()!;

  await ownerPage.reload();
  await expect(ownerPage.getByRole("dialog")).toContainText("Build REST API for tasks");

  await ownerPage.goto(`/acme/mobile-app/tasks/${taskId}`);
  await expect(ownerPage.getByRole("heading", { name: "Nothing here" })).toBeVisible();

  await ownerPage.goto(`/tasks/${taskId}`);
  await expect(ownerPage).toHaveURL(new RegExp(`/acme/website-redesign/tasks/${taskId}$`));

  await ownerPage.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  await expect(ownerPage).toHaveURL(/\/acme\/website-redesign$/);
  await expect(ownerPage.getByRole("dialog")).toHaveCount(0);
});

test("a card can be dropped into an empty column that sits next to a column with cards", async ({ ownerPage }) => {
  await ownerPage.goto(`${BOARD}?priority=medium`);
  const todo = ownerPage.getByRole("region", { name: "To Do" });
  const inProgress = ownerPage.getByRole("region", { name: "In Progress" });
  await expect(inProgress).toContainText("No matches");
  await expect(ownerPage.getByRole("region", { name: "In Review" })).toContainText("Review login page design");

  const card = todo.getByRole("listitem").filter({ hasText: "Decide on brand colors" });
  await dragTo(ownerPage, card, inProgress.getByRole("list"), { y: 40 });
  await expect(inProgress).toContainText("Decide on brand colors");
  await ownerPage.reload();
  await expect(ownerPage.getByRole("region", { name: "In Progress" })).toContainText("Decide on brand colors");

  const moved = ownerPage.getByRole("region", { name: "In Progress" }).getByRole("listitem").filter({ hasText: "Decide on brand colors" });
  await dragTo(ownerPage, moved, ownerPage.getByRole("region", { name: "To Do" }).getByRole("list"), { y: 40 });
  await expect(ownerPage.getByRole("region", { name: "To Do" })).toContainText("Decide on brand colors");
});

test("Escape while editing a description leaves the editor and keeps the task dialog open", async ({ ownerPage }) => {
  await ownerPage.goto(BOARD);
  await ownerPage.getByRole("button", { name: /^Decide on brand colors/ }).click();
  const dialog = ownerPage.getByRole("dialog");
  await dialog.getByRole("button", { name: /^(Edit|Add a description)$/ }).click();
  const editor = dialog.getByPlaceholder(DESCRIPTION_PLACEHOLDER);
  await editor.fill("A draft that Escape should discard");
  await editor.press("Escape");
  await expect(editor).toHaveCount(0);
  await expect(dialog).toBeVisible();
  await expect(dialog).not.toContainText("A draft that Escape should discard");

  await dialog.getByRole("button", { name: /edit title/ }).click();
  await ownerPage.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  await ownerPage.keyboard.press("Escape");
  await expect(ownerPage.getByRole("dialog")).toHaveCount(0);
});

async function createAndClose(page: Page, title: string) {
  await page.goto(BOARD);
  await page.getByRole("button", { name: "New task", exact: true }).click();
  await page.getByLabel("Task title").fill(title);
  await page.getByRole("button", { name: "Create", exact: true }).click();
  const dialog = page.getByRole("dialog");
  const description = dialog.getByPlaceholder(DESCRIPTION_PLACEHOLDER);
  await expect(description).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(description).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Backlog" }).getByText(title)).toBeVisible();
}

test("a card's button moves it to the top of the next column", async ({ ownerPage }) => {
  const title = `Step forward ${stamp()}`;
  await createAndClose(ownerPage, title);

  await ownerPage.getByRole("region", { name: "Backlog" }).getByRole("listitem").filter({ hasText: title }).hover();
  await ownerPage.getByRole("button", { name: `Move ${title} to To Do` }).click();
  await expect(ownerPage.getByRole("region", { name: "To Do" }).getByRole("listitem").first()).toContainText(title);
  await expect(ownerPage.getByRole("button", { name: `Move ${title} to In Progress` })).toHaveCount(1);
  await expect(ownerPage.getByText("Moved to To Do")).toBeVisible();
  await ownerPage.reload();
  await expect(ownerPage.getByRole("region", { name: "To Do" }).getByRole("listitem").first()).toContainText(title);
});

test("Undo puts a moved card back between its old neighbours", async ({ ownerPage }) => {
  const moved = `Comes back ${stamp()}`;
  const above = `Stays above ${stamp()}`;
  await createAndClose(ownerPage, moved);
  await createAndClose(ownerPage, above);
  const backlog = ownerPage.getByRole("region", { name: "Backlog" }).getByRole("listitem");

  await backlog.filter({ hasText: moved }).hover();
  await ownerPage.getByRole("button", { name: `Move ${moved} to To Do` }).click();
  await expect(ownerPage.getByText("Moved to To Do")).toBeVisible();
  const undone = ownerPage.waitForResponse(
    (response) => response.request().method() === "PATCH" && new URL(response.url()).pathname.endsWith("/move"),
  );
  await ownerPage.getByRole("button", { name: "Undo" }).click();
  await undone;

  for (const check of ["before a reload", "after a reload"]) {
    await expect(backlog.nth(0), check).toContainText(above);
    await expect(backlog.nth(1), check).toContainText(moved);
    await ownerPage.reload();
    await expect(backlog.filter({ hasText: above })).toHaveCount(1);
  }
});

test("a card in the last column has no button to move it further", async ({ ownerPage }) => {
  await ownerPage.goto(BOARD);
  const done = ownerPage.getByRole("region", { name: "Done" });
  await expect(done.getByRole("listitem").first()).toBeVisible();
  await expect(done.getByRole("button", { name: /^Move .+ to / })).toHaveCount(0);
  await expect(ownerPage.getByRole("region", { name: "In Review" }).getByRole("button", { name: /^Move .+ to To Deploy$/ }).first()).toBeAttached();
});

test("the open task has one button that takes it to the next column, until it is done", async ({ ownerPage }) => {
  const title = `Walk the board ${stamp()}`;
  await createAndClose(ownerPage, title);
  await ownerPage.getByRole("button", { name: new RegExp(`^${title}`) }).click();
  const dialog = ownerPage.getByRole("dialog");
  const status = dialog.getByRole("combobox", { name: "Status" });

  for (const next of ["To Do", "In Progress", "In Review", "To Deploy", "Done"]) {
    await dialog.getByRole("button", { name: `Move to ${next}` }).click();
    await expect(status).toContainText(next);
  }
  await expect(dialog.getByRole("button", { name: /^Move to / })).toHaveCount(0);
  await ownerPage.keyboard.press("Escape");
  await expect(ownerPage.getByRole("region", { name: "Done" }).getByText(title)).toBeVisible();
});

test("the board keeps work that is approved but not live in its own column before Done", async ({ ownerPage }) => {
  await ownerPage.goto(BOARD);
  const columns = ownerPage.getByRole("region", { name: /^(Backlog|To Do|In Progress|In Review|To Deploy|Done)/ });
  await expect(columns).toHaveCount(6);
  await expect(columns.nth(4)).toHaveAccessibleName(/^To Deploy/);
  await expect(columns.nth(5)).toHaveAccessibleName(/^Done/);
});

test("a task that waits for deployment shows why on its card, until it is done", async ({ ownerPage }) => {
  const title = `Not live yet ${stamp()}`;
  const reason = "No access to the server";
  await createAndClose(ownerPage, title);
  await ownerPage.getByRole("button", { name: new RegExp(`^${title}`) }).click();
  const dialog = ownerPage.getByRole("dialog");
  await expect(dialog.getByLabel("Why it is not live yet")).toHaveCount(0);
  for (const next of ["To Do", "In Progress", "In Review", "To Deploy"]) {
    await dialog.getByRole("button", { name: `Move to ${next}` }).click();
    await expect(dialog.getByRole("combobox", { name: "Status" })).toContainText(next);
  }
  const saved = ownerPage.waitForResponse((response) => response.request().method() === "PATCH" && response.ok());
  await dialog.getByLabel("Why it is not live yet").fill(reason);
  await dialog.getByLabel("Why it is not live yet").blur();
  await saved;
  await ownerPage.keyboard.press("Escape");

  const card = ownerPage.getByRole("region", { name: "To Deploy" }).getByRole("listitem").filter({ hasText: title });
  await expect(card).toContainText(reason);
  await ownerPage.reload();
  await expect(card).toContainText(reason);

  await card.hover();
  await ownerPage.getByRole("button", { name: `Move ${title} to Done` }).click();
  const done = ownerPage.getByRole("region", { name: "Done" }).getByRole("listitem").filter({ hasText: title });
  await expect(done).toBeVisible();
  await expect(done).not.toContainText(reason);
});

async function openInToDeploy(page: Page, title: string) {
  await createAndClose(page, title);
  await page.getByRole("button", { name: new RegExp(`^${title}`) }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("combobox", { name: "Status" }).click();
  await page.getByRole("option", { name: "To Deploy" }).click();
  return { dialog, note: dialog.getByLabel("Why it is not live yet") };
}

test("Undo brings a card back to To Deploy together with its reason", async ({ ownerPage }) => {
  const title = `Reason survives ${stamp()}`;
  const reason = "Waiting for DNS";
  const { note } = await openInToDeploy(ownerPage, title);
  await note.fill(reason);
  const saved = ownerPage.waitForResponse((response) => response.request().method() === "PATCH" && response.ok());
  await note.press("Enter");
  await saved;
  await ownerPage.keyboard.press("Escape");

  const card = ownerPage.getByRole("region", { name: "To Deploy" }).getByRole("listitem").filter({ hasText: title });
  await expect(card).toContainText(reason);
  await card.hover();
  await ownerPage.getByRole("button", { name: `Move ${title} to Done` }).click();
  await expect(ownerPage.getByText("Moved to Done")).toBeVisible();
  const undone = ownerPage.waitForResponse((response) => new URL(response.url()).pathname.endsWith("/move"));
  await ownerPage.getByRole("button", { name: "Undo" }).click();
  await undone;
  await expect(card).toContainText(reason);
  await ownerPage.reload();
  await expect(card).toContainText(reason);
});

test("one click on the next column works while a reason is still being typed", async ({ ownerPage }) => {
  const { dialog, note } = await openInToDeploy(ownerPage, `One click ${stamp()}`);
  await note.fill("Almost there");
  await dialog.getByRole("button", { name: "Move to Done" }).click();
  await expect(dialog.getByRole("combobox", { name: "Status" })).toContainText("Done");
});

test("Escape in the reason field takes back what was typed and keeps the task open", async ({ ownerPage }) => {
  const { dialog, note } = await openInToDeploy(ownerPage, `Escape ${stamp()}`);
  await note.fill("Typed by mistake");
  await note.press("Escape");
  await expect(note).toHaveValue("");
  await expect(dialog).toBeVisible();
  await note.press("Escape");
  await expect(dialog).toHaveCount(0);
});

test("the owner passes the human review with one click on the card, and the filter finds what is still owed", async ({ ownerPage, clientPage }) => {
  const title = `Needs three reviews ${stamp()}`;
  await createAndClose(ownerPage, title);
  await ownerPage.getByRole("button", { name: new RegExp(`^${title}`) }).click();
  const dialog = ownerPage.getByRole("dialog");
  await expect(dialog.getByRole("group", { name: "Reviews" })).toHaveCount(0);
  await dialog.getByRole("combobox", { name: "Status" }).click();
  await ownerPage.getByRole("option", { name: "In Review" }).click();

  const reviews = dialog.getByRole("group", { name: "Reviews" });
  await expect(reviews.getByRole("button", { name: "Human" })).toHaveAttribute("aria-pressed", "false");
  await expect(reviews.getByText("Opus")).toBeVisible();
  await expect(reviews.getByRole("button", { name: /Opus|Fable/ })).toHaveCount(0);
  await ownerPage.keyboard.press("Escape");

  const card = ownerPage.getByRole("region", { name: "In Review" }).getByRole("listitem").filter({ hasText: title });
  await expect(card).toContainText("Waiting for review: Human, Opus, Fable");
  const human = card.getByRole("button", { name: `Human review of ${title}` });
  const saved = ownerPage.waitForResponse((response) => response.request().method() === "PATCH");
  await human.click();
  await expect(human).toHaveAttribute("aria-pressed", "true");
  expect((await saved).ok()).toBe(true);
  await expect(card).toContainText("Waiting for review: Opus, Fable");

  await ownerPage.reload();
  await expect(human).toHaveAttribute("aria-pressed", "true");
  await ownerPage.getByRole("button", { name: new RegExp(`^${title}`) }).click();
  await expect(dialog.getByText("passed the Human review")).toBeVisible();
  await ownerPage.keyboard.press("Escape");

  const filterBar = ownerPage.getByRole("group", { name: "Filter tasks" });
  await filterBar.getByRole("button", { name: /^Review owed/ }).click();
  await ownerPage.getByRole("menuitemcheckbox", { name: "Human" }).click();
  await expect(ownerPage).toHaveURL(/reviewOwed=human/);
  await expect(card).toHaveCount(0);
  await ownerPage.getByRole("menuitemcheckbox", { name: "Human" }).click();
  await expect(ownerPage).not.toHaveURL(/reviewOwed/);
  await ownerPage.getByRole("menuitemcheckbox", { name: "Fable" }).click();
  await expect(ownerPage).toHaveURL(/reviewOwed=fable/);
  await ownerPage.keyboard.press("Escape");
  await expect(card).toBeVisible();

  await clientPage.goto("/acme/website-redesign");
  const seenByClient = clientPage.getByRole("region", { name: "In Review" }).getByRole("listitem").filter({ hasText: title });
  await expect(seenByClient).toContainText("All reviews passed");
  await expect(seenByClient.getByText("Human")).toBeVisible();
  await expect(seenByClient.getByText(/Opus|Fable/)).toHaveCount(0);
  await expect(seenByClient.getByRole("button", { name: /Human review/ })).toHaveCount(0);
  await clientPage.getByRole("group", { name: "Filter tasks" }).getByRole("button", { name: /^Review owed/ }).click();
  await expect(clientPage.getByRole("menuitemcheckbox")).toHaveText(["Human"]);
});

const PRIORITY_RANK: Record<string, number> = { Urgent: 3, High: 2, Medium: 1, Low: 0 };

async function priorityRanks(column: ReturnType<Page["getByRole"]>): Promise<number[]> {
  const texts = await column.getByRole("listitem").allTextContents();
  return texts.map((text) => PRIORITY_RANK[text.match(/Urgent|High|Medium|Low/g)?.at(-1) ?? "Low"]);
}

const isMostPressingFirst = (ranks: number[]) => ranks.every((rank, index) => index === 0 || ranks[index - 1] >= rank);

test("a column ordered by priority from its header stays so after a reload, and goes back to the dragged order", async ({ ownerPage }) => {
  await ownerPage.goto(BOARD);
  const backlog = ownerPage.getByRole("region", { name: "Backlog" });
  await expect(backlog.getByRole("listitem").first()).toBeVisible();
  const dragged = await backlog.getByRole("listitem").allTextContents();
  expect(isMostPressingFirst(await priorityRanks(backlog))).toBe(false);

  await ownerPage.getByRole("button", { name: "Backlog: order of the cards, Manual order" }).click();
  await ownerPage.getByRole("menuitemradio", { name: "Priority" }).click();
  await ownerPage.keyboard.press("Escape");
  await expect(ownerPage.getByRole("button", { name: "Backlog: order of the cards, Priority" })).toBeVisible();
  await expect.poll(async () => isMostPressingFirst(await priorityRanks(backlog))).toBe(true);

  await ownerPage.reload();
  await expect(ownerPage.getByRole("button", { name: "Backlog: order of the cards, Priority" })).toBeVisible();
  expect(isMostPressingFirst(await priorityRanks(backlog))).toBe(true);

  await ownerPage.getByRole("button", { name: "Backlog: order of the cards, Priority" }).click();
  await ownerPage.getByRole("menuitemradio", { name: "Manual order" }).click();
  await ownerPage.keyboard.press("Escape");
  await expect.poll(() => backlog.getByRole("listitem").allTextContents()).toEqual(dragged);
});

test("two filters chosen one right after the other both apply", async ({ ownerPage }) => {
  await ownerPage.goto(BOARD);
  const filterBar = ownerPage.getByRole("group", { name: "Filter tasks" });
  await filterBar.getByRole("button", { name: /^Priority/ }).click();
  await ownerPage.getByRole("menuitemcheckbox", { name: "High" }).click();
  await ownerPage.getByRole("menuitemcheckbox", { name: "Urgent" }).click();
  await expect(ownerPage.getByRole("menuitemcheckbox", { name: "High" })).toBeChecked();
  await expect(ownerPage.getByRole("menuitemcheckbox", { name: "Urgent" })).toBeChecked();
  await expect(ownerPage).toHaveURL(/priority=high(,|%2C)urgent/);
});

test("a filter chosen right after typing a search keeps the filter and the search", async ({ ownerPage }) => {
  await ownerPage.goto(BOARD);
  const filterBar = ownerPage.getByRole("group", { name: "Filter tasks" });
  await filterBar.getByLabel("Search tasks").fill("homepage");
  await filterBar.getByRole("button", { name: "Overdue" }).click();
  await expect(ownerPage).toHaveURL(/search=homepage/);
  await ownerPage.waitForTimeout(400);
  await expect(ownerPage).toHaveURL(/overdue=/);
  await expect(ownerPage).toHaveURL(/search=homepage/);
  await expect(filterBar.getByRole("button", { name: "Overdue" })).toHaveAttribute("aria-pressed", "true");
});

test("a due date is saved once, after its month and its day were both retyped", async ({ ownerPage }) => {
  const title = `Due date ${stamp()}`;
  await createAndClose(ownerPage, title);
  await ownerPage.getByRole("button", { name: new RegExp(`^${title}`) }).click();
  const dialog = ownerPage.getByRole("dialog");
  const due = dialog.getByRole("group", { name: "Due date" });
  const saved = ownerPage.waitForResponse((response) => response.request().method() === "PATCH" && response.ok());
  await due.getByLabel("Year").click();
  await ownerPage.keyboard.type("20300315");
  await saved;
  await expect(due.getByLabel("Day")).toBeEnabled();

  const sent: unknown[] = [];
  ownerPage.on("request", (request) => {
    if (request.method() === "PATCH") sent.push(request.postDataJSON());
  });
  const savedAgain = ownerPage.waitForResponse((response) => response.request().method() === "PATCH" && response.ok());
  await due.getByLabel("Month").click();
  await ownerPage.keyboard.type("0420");
  await savedAgain;
  await expect(due.getByLabel("Day")).toBeEnabled();
  expect(sent).toEqual([{ dueDate: "2030-04-20" }]);

  await ownerPage.reload();
  const reopened = ownerPage.getByRole("dialog").getByRole("group", { name: "Due date" });
  await expect(reopened.getByLabel("Month")).toHaveValue("04");
  await expect(reopened.getByLabel("Day")).toHaveValue("20");
});

test("a click between the parts of a due date keeps what is being typed", async ({ ownerPage }) => {
  const title = `Dash click ${stamp()}`;
  await createAndClose(ownerPage, title);
  await ownerPage.getByRole("button", { name: new RegExp(`^${title}`) }).click();
  const due = ownerPage.getByRole("dialog").getByRole("group", { name: "Due date" });
  await due.getByLabel("Year").click();
  await ownerPage.keyboard.type("2031");
  await due.getByText("-", { exact: true }).first().click();
  await expect(due.getByLabel("Year")).toHaveValue("2031");
  await ownerPage.keyboard.type("0420");
  await expect(due.getByLabel("Day")).toHaveValue("20");
  await ownerPage.keyboard.press("Escape");
});

test("Escape in a half-changed due date puts the saved date back and keeps the task open", async ({ ownerPage }) => {
  const title = `Escape date ${stamp()}`;
  await createAndClose(ownerPage, title);
  await ownerPage.getByRole("button", { name: new RegExp(`^${title}`) }).click();
  const dialog = ownerPage.getByRole("dialog");
  const due = dialog.getByRole("group", { name: "Due date" });
  const saved = ownerPage.waitForResponse((response) => response.request().method() === "PATCH" && response.ok());
  await due.getByLabel("Year").click();
  await ownerPage.keyboard.type("20300315");
  await saved;
  await expect(due.getByLabel("Day")).toBeEnabled();

  await due.getByLabel("Year").click();
  await ownerPage.keyboard.type("2031");
  await ownerPage.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  await expect(due.getByLabel("Year")).toHaveValue("2030");

  await ownerPage.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await ownerPage.getByRole("button", { name: new RegExp(`^${title}`) }).click();
  await expect(ownerPage.getByRole("dialog").getByRole("group", { name: "Due date" }).getByLabel("Year")).toHaveValue("2030");
  await ownerPage.keyboard.press("Escape");
});

test("an opened task shows what the server holds now, not what the board loaded earlier", async ({ ownerPage }) => {
  const title = `Changed elsewhere ${stamp()}`;
  await createAndClose(ownerPage, title);
  const card = ownerPage.getByRole("button", { name: new RegExp(`^${title}`) });
  await card.click();
  await expect(ownerPage).toHaveURL(/\/tasks\/[0-9a-f-]{36}/);
  const taskId = /\/tasks\/([0-9a-f-]{36})/.exec(ownerPage.url())?.[1];
  await ownerPage.keyboard.press("Escape");
  await expect(ownerPage.getByRole("dialog")).toBeHidden();

  const changed = await ownerPage.request.patch(`/api${BOARD}/tasks/${taskId}`, { data: { description: "Written in another tab" } });
  expect(changed.ok()).toBe(true);

  await card.click();
  await expect(ownerPage.getByRole("dialog")).toContainText("Written in another tab");
  await ownerPage.keyboard.press("Escape");
  await expect(ownerPage.getByRole("dialog")).toBeHidden();
});
