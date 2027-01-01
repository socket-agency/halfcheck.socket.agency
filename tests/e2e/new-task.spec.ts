import { devices, type Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { dragTo, stamp } from "./helpers";
import { storageStatePath } from "./users";

const BOARD = "/acme/website-redesign";
const TASKS_API = `/api${BOARD}/tasks`;
const SEVERAL_FETCHES_MS = 12_000;
const COMFORTABLE_TOUCH_PX = 40;
const DESCRIPTION_PLACEHOLDER = "What is this about? Markdown works.";

const column = (page: Page, name: string) => page.getByRole("region", { name });
const cards = (page: Page, name: string) => column(page, name).getByRole("listitem");
const plusIn = (page: Page, name: string) => column(page, name).getByRole("button", { name: `New task in ${name}` });
const draftIn = (page: Page, name: string) => column(page, name).getByLabel("Task title");

async function holdTheSave(page: Page) {
  let save = () => {};
  const released = new Promise<void>((resolve) => (save = resolve));
  await page.route(`**${TASKS_API}`, async (route) => {
    if (route.request().method() === "POST") await released;
    await route.continue();
  });
  return save;
}

test("the button under the last card adds a task at the bottom of its column and opens it", async ({ ownerPage }) => {
  const title = `Born in review ${stamp()}`;
  await ownerPage.goto(BOARD);
  const lastCard = await cards(ownerPage, "In Review").last().boundingBox();
  const plus = await plusIn(ownerPage, "In Review").boundingBox();
  expect(plus!.y).toBeGreaterThanOrEqual(lastCard!.y + lastCard!.height);

  await plusIn(ownerPage, "In Review").click();
  await expect(draftIn(ownerPage, "In Review")).toBeFocused();
  await expect(column(ownerPage, "In Review").getByText("Enter to create, Shift+Enter to add another")).toBeVisible();
  await ownerPage.keyboard.type(title);
  await ownerPage.keyboard.press("Enter");

  const dialog = ownerPage.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: title })).toBeVisible();
  await expect(dialog.getByRole("combobox", { name: "Status" })).toContainText("In Review");
  await expect(dialog.getByPlaceholder(DESCRIPTION_PLACEHOLDER)).toBeFocused();
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(ownerPage.getByRole("button", { name: new RegExp(`^${title}`) })).toBeFocused();
  await expect(draftIn(ownerPage, "In Review")).toHaveCount(0);

  await expect(cards(ownerPage, "In Review").last()).toContainText(title);
  await ownerPage.reload();
  await expect(cards(ownerPage, "In Review").last()).toContainText(title);
});

test("Shift+Enter adds one task after the other without opening them", async ({ ownerPage }) => {
  const first = `First of two ${stamp()}`;
  const second = `Second of two ${stamp()}`;
  await ownerPage.goto(BOARD);
  await plusIn(ownerPage, "To Do").click();
  const draft = draftIn(ownerPage, "To Do");
  for (const title of [first, second]) {
    await draft.fill(title);
    await ownerPage.keyboard.press("Shift+Enter");
    await expect(cards(ownerPage, "To Do").last()).toContainText(title);
    await expect(draft).toHaveValue("");
    await expect(draft).toBeFocused();
    await expect(draft).toBeInViewport();
  }
  await expect(cards(ownerPage, "To Do").nth(-2)).toContainText(first);
  await expect(ownerPage.getByRole("dialog")).toHaveCount(0);

  await ownerPage.keyboard.press("Escape");
  await expect(draft).toHaveCount(0);
  await expect(plusIn(ownerPage, "To Do")).toBeFocused();
});

test("the next title can be typed while the task before it is still being saved", async ({ ownerPage }) => {
  await ownerPage.goto(BOARD);
  const save = await holdTheSave(ownerPage);
  await plusIn(ownerPage, "To Do").click();
  const title = `Saved slowly ${stamp()}`;
  await ownerPage.keyboard.type(title);
  await ownerPage.keyboard.press("Shift+Enter");
  await ownerPage.keyboard.type("Typed in the meantime");
  save();
  await expect(cards(ownerPage, "To Do").last()).toContainText(title);
  await expect(draftIn(ownerPage, "To Do")).toHaveValue("Typed in the meantime");
});

test("titles entered faster than they are saved each become a task of their own", async ({ ownerPage }) => {
  await ownerPage.goto(BOARD);
  const save = await holdTheSave(ownerPage);
  await plusIn(ownerPage, "To Do").click();
  const first = `Fast one ${stamp()}`;
  const second = `Fast two ${stamp()}`;
  await ownerPage.keyboard.type(first);
  await ownerPage.keyboard.press("Shift+Enter");
  await ownerPage.keyboard.type(second);
  await ownerPage.keyboard.press("Shift+Enter");
  await ownerPage.keyboard.type("Third, still typed");
  save();
  await expect(cards(ownerPage, "To Do").last()).toContainText(second);
  await expect(cards(ownerPage, "To Do").nth(-2)).toContainText(first);
  await expect(draftIn(ownerPage, "To Do")).toHaveValue("Third, still typed");
});

test("leaving the draft closes it when it is empty and keeps it when a title is typed", async ({ ownerPage }) => {
  await ownerPage.goto(BOARD);
  await plusIn(ownerPage, "To Do").click();
  await ownerPage.getByRole("heading", { level: 1 }).click();
  await expect(draftIn(ownerPage, "To Do")).toHaveCount(0);

  await plusIn(ownerPage, "To Do").click();
  await ownerPage.keyboard.type("Half-typed");
  await plusIn(ownerPage, "In Progress").click();
  await expect(draftIn(ownerPage, "In Progress")).toBeFocused();
  await expect(draftIn(ownerPage, "To Do")).toHaveValue("Half-typed");
});

test("a title whose task could not be saved stays in the draft", async ({ ownerPage }) => {
  await ownerPage.goto(BOARD);
  await ownerPage.route(`**${TASKS_API}`, (route) =>
    route.request().method() === "POST" ? route.fulfill({ status: 500, json: { error: "The database is asleep" } }) : route.continue(),
  );
  for (const keys of ["Enter", "Shift+Enter"]) {
    await plusIn(ownerPage, "To Do").click();
    await ownerPage.keyboard.type("Not lost");
    await ownerPage.keyboard.press(keys);
    await expect(ownerPage.getByText("The database is asleep").first()).toBeVisible();
    await expect(draftIn(ownerPage, "To Do")).toHaveValue("Not lost");
    await expect(draftIn(ownerPage, "To Do")).toBeFocused();
    await ownerPage.keyboard.press("Escape");
    await expect(draftIn(ownerPage, "To Do")).toHaveCount(0);
  }
});

test("a half-typed draft stays while the board updates and a card is dropped into its column", async ({ ownerPage }) => {
  const title = `Dropped near a draft ${stamp()}`;
  await ownerPage.goto(`${BOARD}?search=${encodeURIComponent(title)}`);
  await plusIn(ownerPage, "To Do").click();
  await ownerPage.keyboard.type("Half-typed");
  expect((await ownerPage.request.post(TASKS_API, { data: { title } })).ok()).toBe(true);
  const card = cards(ownerPage, "Backlog").filter({ hasText: title });
  await expect(card).toBeVisible({ timeout: SEVERAL_FETCHES_MS });

  await dragTo(ownerPage, card, draftIn(ownerPage, "To Do"), { y: 120 });
  await expect(cards(ownerPage, "To Do").filter({ hasText: title })).toBeVisible();
  await expect(draftIn(ownerPage, "To Do")).toHaveValue("Half-typed");
});

test("a new task does not pull back a person who left the draft before it was saved", async ({ ownerPage }) => {
  await ownerPage.goto(BOARD);
  const save = await holdTheSave(ownerPage);
  await plusIn(ownerPage, "Backlog").click();
  await ownerPage.keyboard.type(`Left behind ${stamp()}`);
  await ownerPage.keyboard.press("Enter");
  await ownerPage.getByRole("navigation", { name: "Agency" }).getByRole("link", { name: "All tasks" }).click();
  await expect(ownerPage.getByRole("heading", { name: "All tasks" })).toBeVisible();

  save();
  await expect(ownerPage.getByText("Task added")).toBeVisible();
  await expect(ownerPage).toHaveURL(/\/acme\/all-tasks$/);
});

test("a task that the filters hide is announced when it is added without opening", async ({ ownerPage }) => {
  await ownerPage.goto(`${BOARD}?priority=urgent`);
  await plusIn(ownerPage, "To Do").click();
  await ownerPage.keyboard.type(`Filtered away ${stamp()}`);
  await ownerPage.keyboard.press("Shift+Enter");
  await expect(ownerPage.getByText("The filters hide it on this board.")).toBeVisible();
});

test("a task added in a column of one repository belongs to that repository", async ({ ownerPage }) => {
  const repositories = `/api${BOARD}/repositories`;
  const { repository } = await (await ownerPage.request.post(repositories, { data: { name: `Engine ${stamp()}` } })).json();
  await ownerPage.goto(`${BOARD}?repositoryId=${repository.id}`);
  await plusIn(ownerPage, "To Do").click();
  await ownerPage.keyboard.type(`Engine task ${stamp()}`);
  await ownerPage.keyboard.press("Enter");
  await expect(ownerPage.getByRole("dialog").getByRole("combobox", { name: "Repository" })).toContainText(repository.name);
  expect((await ownerPage.request.delete(`${repositories}/${repository.id}`)).ok()).toBe(true);
});

test("a client is offered a new task in the backlog only", async ({ clientPage }) => {
  await clientPage.goto(BOARD);
  await expect(clientPage.getByRole("button", { name: /^New task in / })).toHaveCount(1);
  const title = `Client wish ${stamp()}`;
  await plusIn(clientPage, "Backlog").click();
  await clientPage.keyboard.type(title);
  await clientPage.keyboard.press("Shift+Enter");
  await expect(cards(clientPage, "Backlog").last()).toContainText(title);
});

test("the button in a column is large enough for a finger on a phone", async ({ browser }) => {
  const context = await browser.newContext({ ...devices["Pixel 7"], storageState: storageStatePath("owner") });
  const page = await context.newPage();
  await page.goto(BOARD);
  const plus = plusIn(page, "Backlog");
  await expect(plus).toBeInViewport({ ratio: 1 });
  expect((await plus.boundingBox())!.height).toBeGreaterThanOrEqual(COMFORTABLE_TOUCH_PX);
  await plus.tap();
  await expect(draftIn(page, "Backlog")).toBeInViewport({ ratio: 1 });
  expect((await draftIn(page, "Backlog").boundingBox())!.height).toBeGreaterThanOrEqual(COMFORTABLE_TOUCH_PX);
  await context.close();
});

const topButton = (page: Page) => page.getByRole("button", { name: "New task", exact: true });
const composer = (page: Page) => page.getByRole("dialog", { name: "New task" });
const composerTitle = (page: Page) => composer(page).getByLabel("Task title");
const openTask = (page: Page, title: string) => page.getByRole("dialog", { name: title });

async function openByKeyOnceThePageListens(page: Page) {
  await expect(async () => {
    if (!(await composer(page).isVisible())) await page.keyboard.press("n");
    await expect(composerTitle(page)).toBeFocused({ timeout: 500 });
  }).toPass();
}

test("the composer creates a task with the chosen status and priority on top of its column, and opens it", async ({ ownerPage }) => {
  const title = `Composed ${stamp()}`;
  await ownerPage.goto(BOARD);
  await topButton(ownerPage).click();
  await expect(composerTitle(ownerPage)).toBeFocused();
  const status = composer(ownerPage).getByRole("combobox", { name: "Status" });
  const priority = composer(ownerPage).getByRole("combobox", { name: "Priority" });
  await expect(status).toContainText("Backlog");
  await expect(priority).toContainText("Medium");
  await expect(composer(ownerPage).getByText(/press N/)).toBeVisible();

  await ownerPage.keyboard.type(title);
  await status.click();
  await ownerPage.getByRole("option", { name: "To Do" }).click();
  await priority.click();
  await ownerPage.getByRole("option", { name: "High" }).click();
  await composer(ownerPage).getByRole("button", { name: "Create", exact: true }).click();

  const task = openTask(ownerPage, title);
  await expect(task.getByPlaceholder(DESCRIPTION_PLACEHOLDER)).toBeFocused();
  await expect(composer(ownerPage)).toHaveCount(0);
  await expect(task.getByRole("combobox", { name: "Status" })).toContainText("To Do");
  await expect(task.getByRole("combobox", { name: "Priority" })).toContainText("High");
  await task.getByRole("button", { name: "Close" }).click();
  await expect(cards(ownerPage, "To Do").first()).toContainText(title);
});

test("N opens the composer, except while typing or while something is open", async ({ ownerPage }) => {
  await ownerPage.goto(BOARD);
  const search = ownerPage.getByLabel("Search tasks");
  await search.click();
  await ownerPage.keyboard.press("n");
  await expect(search).toHaveValue("n");
  await expect(composer(ownerPage)).toHaveCount(0);
  await search.fill("");
  await search.blur();

  await ownerPage.getByRole("group", { name: "Filter tasks" }).getByRole("button", { name: /^Priority/ }).click();
  await expect(ownerPage.getByRole("menu")).toBeVisible();
  await ownerPage.keyboard.press("n");
  await expect(composer(ownerPage)).toHaveCount(0);
  await ownerPage.keyboard.press("Escape");
  await expect(ownerPage.getByRole("menu")).toHaveCount(0);

  await ownerPage.getByRole("button", { name: /^Review login page design/ }).click();
  await expect(openTask(ownerPage, "Review login page design")).toBeVisible();
  await ownerPage.keyboard.press("n");
  await expect(composer(ownerPage)).toHaveCount(0);
  await ownerPage.keyboard.press("Escape");
  await expect(ownerPage.getByRole("dialog")).toHaveCount(0);

  await ownerPage.keyboard.press("n");
  await expect(composerTitle(ownerPage)).toBeFocused();
  await expect(composerTitle(ownerPage)).toHaveValue("");
});

test("Ctrl+Enter creates the task from any field of the composer", async ({ ownerPage }) => {
  const title = `From a chip ${stamp()}`;
  await ownerPage.goto(BOARD);
  await openByKeyOnceThePageListens(ownerPage);
  await composerTitle(ownerPage).fill(title);
  await composer(ownerPage).getByRole("combobox", { name: "Priority" }).focus();
  await ownerPage.keyboard.press("ControlOrMeta+Enter");
  await expect(openTask(ownerPage, title)).toBeVisible();
  await expect(ownerPage.getByRole("option")).toHaveCount(0);
});

test("the composer closes on Escape and on Cancel, and gives the focus back to its button", async ({ ownerPage }) => {
  await ownerPage.goto(BOARD);
  await openByKeyOnceThePageListens(ownerPage);
  await composerTitle(ownerPage).fill("Changed my mind");
  await composer(ownerPage).getByRole("combobox", { name: "Status" }).click();
  await expect(ownerPage.getByRole("option", { name: "To Do" })).toBeVisible();
  await ownerPage.keyboard.press("Escape");
  await expect(ownerPage.getByRole("option")).toHaveCount(0);
  await expect(composerTitle(ownerPage)).toHaveValue("Changed my mind");
  await ownerPage.keyboard.press("Escape");
  await expect(composer(ownerPage)).toHaveCount(0);
  await expect(topButton(ownerPage)).toBeFocused();

  await topButton(ownerPage).click();
  await expect(composerTitle(ownerPage)).toHaveValue("");
  await composer(ownerPage).getByRole("button", { name: "Cancel" }).click();
  await expect(composer(ownerPage)).toHaveCount(0);
  await expect(topButton(ownerPage)).toBeFocused();
});

test("the composer asks for a title before it creates anything", async ({ ownerPage }) => {
  await ownerPage.goto(BOARD);
  await openByKeyOnceThePageListens(ownerPage);
  await composer(ownerPage).getByRole("button", { name: "Create", exact: true }).click();
  await expect(composer(ownerPage).getByRole("alert")).toHaveText("Write a title first.");
  await expect(composerTitle(ownerPage)).toBeFocused();
  await ownerPage.keyboard.type("T");
  await expect(composer(ownerPage).getByRole("alert")).toHaveCount(0);
});

test("the composer starts with the repository that the board shows, and can change it", async ({ ownerPage }) => {
  const repositories = `/api${BOARD}/repositories`;
  const { repository } = await (await ownerPage.request.post(repositories, { data: { name: `Composer ${stamp()}` } })).json();
  await ownerPage.goto(`${BOARD}?repositoryId=${repository.id}`);
  await openByKeyOnceThePageListens(ownerPage);
  const chip = composer(ownerPage).getByRole("combobox", { name: "Repository" });
  await expect(chip).toContainText(repository.name);
  await chip.click();
  await ownerPage.getByRole("option", { name: "General" }).click();
  const title = `For nobody's repository ${stamp()}`;
  await composerTitle(ownerPage).fill(title);
  await ownerPage.keyboard.press("Enter");
  await expect(openTask(ownerPage, title).getByRole("combobox", { name: "Repository" })).toContainText("General");
  expect((await ownerPage.request.delete(`${repositories}/${repository.id}`)).ok()).toBe(true);
});

test("a second, impatient click on Create makes one task and still opens it", async ({ ownerPage }) => {
  const title = `Clicked twice ${stamp()}`;
  await ownerPage.goto(BOARD);
  const save = await holdTheSave(ownerPage);
  await openByKeyOnceThePageListens(ownerPage);
  await composerTitle(ownerPage).fill(title);
  const create = await composer(ownerPage).getByRole("button", { name: "Create", exact: true }).boundingBox();
  const middle = [create!.x + create!.width / 2, create!.y + create!.height / 2] as const;
  await ownerPage.mouse.click(...middle);
  await expect(composer(ownerPage).getByRole("button", { name: /^Creating/ })).toBeDisabled();
  await ownerPage.mouse.click(...middle);
  save();
  await expect(openTask(ownerPage, title)).toBeVisible();
  await ownerPage.keyboard.press("Escape");
  await ownerPage.keyboard.press("Escape");
  await expect(cards(ownerPage, "Backlog").filter({ hasText: title })).toHaveCount(1);
});

test("a composer that is closed during the save adds the task without opening it", async ({ ownerPage }) => {
  const title = `Closed during the save ${stamp()}`;
  await ownerPage.goto(BOARD);
  const save = await holdTheSave(ownerPage);
  await openByKeyOnceThePageListens(ownerPage);
  await composerTitle(ownerPage).fill(title);
  await ownerPage.keyboard.press("Enter");
  await ownerPage.keyboard.press("Escape");
  await expect(composer(ownerPage)).toHaveCount(0);
  await ownerPage.keyboard.press("n");
  await expect(composerTitle(ownerPage)).toBeFocused();
  await ownerPage.keyboard.type("The next task");
  save();
  await expect(ownerPage.getByText("Task added")).toBeVisible();
  await expect(composerTitle(ownerPage)).toHaveValue("The next task");
  await expect(openTask(ownerPage, title)).toHaveCount(0);
  await ownerPage.keyboard.press("Escape");
  await expect(cards(ownerPage, "Backlog").first()).toContainText(title);
});

test("a composer whose task could not be saved stays open with its title", async ({ ownerPage }) => {
  await ownerPage.goto(BOARD);
  await ownerPage.route(`**${TASKS_API}`, (route) =>
    route.request().method() === "POST" ? route.fulfill({ status: 500, json: { error: "The database is asleep" } }) : route.continue(),
  );
  await openByKeyOnceThePageListens(ownerPage);
  await composerTitle(ownerPage).fill("Not lost");
  await composer(ownerPage).getByRole("button", { name: "Create", exact: true }).click();
  await expect(ownerPage.getByText("The database is asleep")).toBeVisible();
  await expect(composerTitle(ownerPage)).toHaveValue("Not lost");
  await expect(composerTitle(ownerPage)).toBeFocused();
});

test("the composer fits a phone, with fields large enough for a finger", async ({ browser }) => {
  const context = await browser.newContext({ ...devices["Pixel 7"], storageState: storageStatePath("owner") });
  const page = await context.newPage();
  await page.goto(BOARD);
  await topButton(page).tap();
  await expect(composerTitle(page)).toBeFocused();
  await expect(composer(page)).toBeInViewport({ ratio: 1 });
  for (const control of [
    composerTitle(page),
    composer(page).getByRole("combobox", { name: "Status" }),
    composer(page).getByRole("combobox", { name: "Priority" }),
    composer(page).getByRole("button", { name: "Create", exact: true }),
    composer(page).getByRole("button", { name: "Cancel" }),
  ]) {
    await expect.poll(async () => Math.round((await control.boundingBox())!.height)).toBeGreaterThanOrEqual(COMFORTABLE_TOUCH_PX);
  }
  await context.close();
});
