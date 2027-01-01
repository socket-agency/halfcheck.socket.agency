import { devices, type Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { dragTo, stamp } from "./helpers";
import { storageStatePath } from "./users";

const PHONE = { width: 390, height: 844 };
const WIDE = { width: 2100, height: 1000 };
const BOARD = "/acme/website-redesign";
const API = `/api${BOARD}`;
const COMFORTABLE_TOUCH_PX = 40;
const UNTIL_THE_DRAG_HEARS_KEYS_MS = 100;

interface Repository {
  id: string;
  name: string;
}

const viewButton = (page: Page, name: "Columns" | "Lanes") =>
  page.getByRole("radiogroup", { name: "View of the board" }).getByRole("radio", { name });
const lane = (page: Page, name: string) => page.getByRole("region", { name });
const cell = (page: Page, status: string, repository: string) => page.getByRole("group", { name: `${status}, ${repository}` });
const cardsOf = (page: Page, status: string, repository: string) => cell(page, status, repository).locator("[data-open-task]");
const card = (page: Page, title: string) => page.getByRole("button", { name: new RegExp(`^${title}`) });
const grip = (page: Page, title: string) => page.getByRole("button", { name: `Drag ${title}`, exact: true });

async function addRepository(page: Page, name: string): Promise<Repository> {
  const answer = await page.request.post(`${API}/repositories`, { data: { name: `${name} ${stamp()}` } });
  expect(answer.ok()).toBe(true);
  return (await answer.json()).repository;
}

async function addTask(page: Page, title: string, status: string, repository?: Repository): Promise<string> {
  const data = { title, status, repositoryId: repository?.id ?? null, place: "bottom" };
  const answer = await page.request.post(`${API}/tasks`, { data });
  expect(answer.ok()).toBe(true);
  return (await answer.json()).task.id;
}

async function storedTask(page: Page, id: string) {
  return (await (await page.request.get(`${API}/tasks/${id}`)).json()).task;
}

async function openLanes(page: Page, address = BOARD) {
  await page.goto(address);
  await viewButton(page, "Lanes").click();
  await expect(viewButton(page, "Lanes")).toBeChecked();
}

let taskIdsBefore: string[] = [];
let repositoryIdsBefore: string[] = [];

async function taskIds(page: Page): Promise<string[]> {
  const { tasks } = await (await page.request.get(`${API}/tasks`)).json();
  return tasks.map(({ id }: { id: string }) => id);
}

async function repositoryIds(page: Page): Promise<string[]> {
  const { repositories } = await (await page.request.get(`${API}/repositories`)).json();
  return repositories.map(({ id }: Repository) => id);
}

test.beforeEach(async ({ ownerPage }) => {
  taskIdsBefore = await taskIds(ownerPage);
  repositoryIdsBefore = await repositoryIds(ownerPage);
});

test.afterEach(async ({ ownerPage }) => {
  const added = (await taskIds(ownerPage)).filter((id) => !taskIdsBefore.includes(id));
  for (const id of added) expect((await ownerPage.request.delete(`${API}/tasks/${id}`)).ok()).toBe(true);
  const addedRepositories = (await repositoryIds(ownerPage)).filter((id) => !repositoryIdsBefore.includes(id));
  for (const id of addedRepositories) expect((await ownerPage.request.delete(`${API}/repositories/${id}`)).ok()).toBe(true);
});

test("the switch offers lanes from the first repository on, and its choice stays after a reload without going into the address", async ({ ownerPage }) => {
  await ownerPage.goto(BOARD);
  await expect(ownerPage.getByRole("region", { name: "Backlog" })).toBeVisible();
  await expect(viewButton(ownerPage, "Columns")).toBeChecked();
  await expect(viewButton(ownerPage, "Lanes")).toHaveCount(0);

  const api = await addRepository(ownerPage, "API");
  await ownerPage.reload();
  await expect(viewButton(ownerPage, "Columns")).toBeChecked();
  await expect(lane(ownerPage, api.name)).toHaveCount(0);

  await viewButton(ownerPage, "Columns").focus();
  await ownerPage.keyboard.press("ArrowRight");
  await expect(viewButton(ownerPage, "Lanes")).toBeFocused();
  await expect(viewButton(ownerPage, "Lanes")).toBeChecked();
  await expect(ownerPage.getByText("One row per repository, across the same columns.").last()).toBeVisible();
  await expect(lane(ownerPage, api.name)).toBeVisible();
  await expect(ownerPage).toHaveURL(new RegExp(`${BOARD}$`));

  await ownerPage.reload();
  await expect(viewButton(ownerPage, "Lanes")).toBeChecked();
  await expect(lane(ownerPage, api.name)).toBeVisible();

  await viewButton(ownerPage, "Columns").click();
  await expect(lane(ownerPage, api.name)).toHaveCount(0);
  await expect(ownerPage.getByRole("region", { name: "Backlog" })).toBeVisible();
});

test("a person who chose lanes does not see the columns first while the page is loading", async ({ ownerPage }) => {
  await addRepository(ownerPage, "API");
  await openLanes(ownerPage);
  await ownerPage.route("**/_next/static/**/*.js", (route) => route.abort());
  const backlog = ownerPage.locator("#column-backlog");

  await ownerPage.reload();
  await expect(ownerPage.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(backlog).toBeAttached();
  await expect(backlog).toBeHidden();

  await ownerPage.evaluate(() => localStorage.clear());
  await ownerPage.reload();
  await expect(backlog).toBeVisible();
});

test("lanes split the same columns by repository, and the filters and the address narrow them", async ({ ownerPage }) => {
  const api = await addRepository(ownerPage, "API");
  const web = await addRepository(ownerPage, "Web");
  const suffix = stamp();
  await addTask(ownerPage, `Endpoint ${suffix}`, "todo", api);
  await addTask(ownerPage, `Button ${suffix}`, "in_progress", web);
  await addTask(ownerPage, `Pricing ${suffix}`, "todo");

  await openLanes(ownerPage);
  await expect(ownerPage.getByRole("main").getByRole("heading", { level: 2 }).filter({ hasText: /^(API|Web|General)/ })).toContainText([api.name, web.name, "General"]);
  await expect(cell(ownerPage, "To Do", api.name)).toContainText(`Endpoint ${suffix}`);
  await expect(cell(ownerPage, "In Progress", web.name)).toContainText(`Button ${suffix}`);
  await expect(cell(ownerPage, "To Do", "General")).toContainText(`Pricing ${suffix}`);
  await expect(card(ownerPage, `Endpoint ${suffix}`)).not.toContainText(api.name);
  await expect(lane(ownerPage, api.name)).toContainText("1 task");

  await ownerPage.getByLabel("Search tasks").fill(`Endpoint ${suffix}`);
  await expect(lane(ownerPage, web.name)).toContainText("0 tasks");
  await expect(lane(ownerPage, api.name)).toContainText("1 task");

  await openLanes(ownerPage, `${BOARD}?repositoryId=${api.id}`);
  await expect(lane(ownerPage, api.name)).toBeVisible();
  await expect(lane(ownerPage, web.name)).toHaveCount(0);
  await expect(lane(ownerPage, "General")).toHaveCount(0);
});

test("the column headers stay in sight while the lanes scroll, and order the cards of every lane", async ({ ownerPage }) => {
  const api = await addRepository(ownerPage, "API");
  const suffix = stamp();
  const low = await addTask(ownerPage, `Calm ${suffix}`, "todo", api);
  const urgent = await addTask(ownerPage, `Burning ${suffix}`, "todo", api);
  await ownerPage.request.patch(`${API}/tasks/${low}`, { data: { priority: "low" } });
  await ownerPage.request.patch(`${API}/tasks/${urgent}`, { data: { priority: "urgent" } });
  await ownerPage.setViewportSize({ width: 1280, height: 500 });
  await openLanes(ownerPage);

  await expect(cardsOf(ownerPage, "To Do", api.name)).toContainText([`Calm ${suffix}`, `Burning ${suffix}`]);
  const sort = ownerPage.getByRole("button", { name: /^To Do: order of the cards/ });
  await sort.click();
  await ownerPage.getByRole("menuitemradio", { name: "Priority" }).click();
  await ownerPage.keyboard.press("Escape");
  await expect(cardsOf(ownerPage, "To Do", api.name)).toContainText([`Burning ${suffix}`, `Calm ${suffix}`]);

  await lane(ownerPage, "General").getByText(/New task|Nothing here yet/).first().scrollIntoViewIfNeeded();
  await cell(ownerPage, "To Do", "General").evaluate((element) => element.scrollIntoView({ block: "end" }));
  await expect(card(ownerPage, `Burning ${suffix}`)).not.toBeInViewport();
  await expect(sort).toBeInViewport({ ratio: 1 });
});

test("the column headers and the names of the lanes stand where the columns stood", async ({ ownerPage }) => {
  const api = await addRepository(ownerPage, "API");
  await ownerPage.goto(BOARD);
  const header = ownerPage.getByRole("heading", { name: "Backlog" });
  const before = await header.boundingBox();
  await viewButton(ownerPage, "Lanes").click();
  await expect(lane(ownerPage, api.name)).toBeVisible();
  expect(await header.boundingBox()).toEqual(before);
  const edgeOf = async (locator: ReturnType<Page["locator"]>) => (await locator.boundingBox())!.x;
  expect(await edgeOf(lane(ownerPage, api.name).getByRole("heading"))).toBe(await edgeOf(lane(ownerPage, api.name)));
});

test("a card in a lane steps forward inside its lane, and a change made elsewhere arrives", async ({ ownerPage }) => {
  const api = await addRepository(ownerPage, "API");
  const suffix = stamp();
  const id = await addTask(ownerPage, `Stepping ${suffix}`, "todo", api);
  await openLanes(ownerPage);
  await ownerPage.getByRole("button", { name: `Move Stepping ${suffix} to In Progress` }).focus();
  await ownerPage.keyboard.press("Enter");
  await expect(cell(ownerPage, "In Progress", api.name)).toContainText(`Stepping ${suffix}`);

  await ownerPage.request.patch(`${API}/tasks/${id}`, { data: { status: "done" } });
  await expect(cell(ownerPage, "Done", api.name)).toContainText(`Stepping ${suffix}`);
  await card(ownerPage, `Stepping ${suffix}`).click();
  await expect(ownerPage.getByRole("dialog", { name: `Stepping ${suffix}` })).toBeVisible();
});

test("lanes fit a phone: the switch is large enough for a finger and only the board scrolls sideways", async ({ browser, ownerPage }) => {
  const api = await addRepository(ownerPage, `API ${"with a long name ".repeat(2)}`);
  await addTask(ownerPage, `Endpoint ${stamp()}`, "backlog", api);
  const context = await browser.newContext({ ...devices["Pixel 7"], viewport: PHONE, storageState: storageStatePath("owner") });
  const page = await context.newPage();
  await openLanes(page);
  expect((await viewButton(page, "Lanes").boundingBox())!.height).toBeGreaterThanOrEqual(COMFORTABLE_TOUCH_PX);
  expect(await page.evaluate(() => [...document.querySelectorAll("html, main")].some((element) => element.scrollWidth > element.clientWidth))).toBe(false);

  const heading = lane(page, api.name).getByRole("heading", { level: 2 });
  await cell(page, "Done", api.name).evaluate((element) => element.scrollIntoView({ inline: "end", block: "nearest" }));
  await expect(heading).toBeInViewport({ ratio: 1 });
  const top = (await cell(page, "Done", api.name).boundingBox())!.y;
  const title = (await heading.boundingBox())!;
  expect(title.y + title.height).toBeLessThanOrEqual(top);
  await context.close();
});

test("a new task under a cell belongs to the repository of its lane, and a half-typed title stays while the board updates", async ({ ownerPage }) => {
  const api = await addRepository(ownerPage, "API");
  const suffix = stamp();
  await openLanes(ownerPage);
  const plus = (place: string) => ownerPage.getByRole("button", { name: `New task in ${place}` });

  await plus(`To Do, ${api.name}`).click();
  await ownerPage.keyboard.type(`For the API ${suffix}`);
  await ownerPage.keyboard.press("Shift+Enter");
  await expect(cardsOf(ownerPage, "To Do", api.name)).toContainText([`For the API ${suffix}`]);

  await ownerPage.keyboard.type("Half-typed");
  await addTask(ownerPage, `From elsewhere ${suffix}`, "todo", api);
  await expect(cardsOf(ownerPage, "To Do", api.name)).toContainText([`For the API ${suffix}`, `From elsewhere ${suffix}`]);
  await expect(cell(ownerPage, "To Do", api.name).getByLabel("Task title")).toHaveValue("Half-typed");

  await plus("In Progress, General").click();
  await ownerPage.keyboard.type(`For nobody ${suffix}`);
  await ownerPage.keyboard.press("Enter");
  await expect(ownerPage.getByRole("dialog").getByRole("combobox", { name: "Repository" })).toContainText("General");
  await ownerPage.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  await expect(cardsOf(ownerPage, "In Progress", "General").last()).toContainText(`For nobody ${suffix}`);
});

test("a collapsed lane shows only its header, stays collapsed after a reload, and keeps a half-typed title", async ({ ownerPage }) => {
  const api = await addRepository(ownerPage, "API");
  const suffix = stamp();
  await addTask(ownerPage, `Hidden ${suffix}`, "todo", api);
  await openLanes(ownerPage);
  const toggle = ownerPage.getByRole("button", { name: new RegExp(`^${api.name}`) });
  await ownerPage.getByRole("button", { name: `New task in To Do, ${api.name}` }).click();
  await ownerPage.keyboard.type("Half-typed");

  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(card(ownerPage, `Hidden ${suffix}`)).toBeHidden();
  await expect(lane(ownerPage, api.name)).toContainText("1 task");
  await expect(cell(ownerPage, "To Do", "General")).toBeVisible();

  await toggle.click();
  await expect(cell(ownerPage, "To Do", api.name).getByLabel("Task title")).toHaveValue("Half-typed");
  await toggle.click();
  await ownerPage.reload();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(card(ownerPage, `Hidden ${suffix}`)).toBeHidden();

  await ownerPage.goto(`${BOARD}?repositoryId=${api.id}`);
  await expect(card(ownerPage, `Hidden ${suffix}`)).toBeVisible();
});

test("a drop inside a lane puts the card next to its neighbour in that lane, whatever other lanes hold between them", async ({ ownerPage }) => {
  const api = await addRepository(ownerPage, "API");
  const web = await addRepository(ownerPage, "Web");
  const suffix = stamp();
  await addTask(ownerPage, `First ${suffix}`, "in_progress", api);
  await addTask(ownerPage, `Between ${suffix}`, "in_progress", web);
  await addTask(ownerPage, `Second ${suffix}`, "in_progress", api);
  const moved = await addTask(ownerPage, `Moved ${suffix}`, "todo", api);
  await ownerPage.setViewportSize(WIDE);
  await openLanes(ownerPage);
  const inProgress = cardsOf(ownerPage, "In Progress", api.name);

  await dragTo(ownerPage, card(ownerPage, `Moved ${suffix}`), card(ownerPage, `Second ${suffix}`), { y: -20 });
  await expect(inProgress).toContainText([`First ${suffix}`, `Moved ${suffix}`, `Second ${suffix}`]);
  await dragTo(ownerPage, card(ownerPage, `Moved ${suffix}`), card(ownerPage, `First ${suffix}`), { y: -20 });
  await expect(inProgress).toContainText([`Moved ${suffix}`, `First ${suffix}`, `Second ${suffix}`]);
  await dragTo(ownerPage, card(ownerPage, `Moved ${suffix}`), cell(ownerPage, "In Review", api.name));
  await expect(cardsOf(ownerPage, "In Review", api.name)).toContainText([`Moved ${suffix}`]);
  await ownerPage.reload();
  await expect(cardsOf(ownerPage, "In Review", api.name)).toContainText([`Moved ${suffix}`]);
  await expect(inProgress).toContainText([`First ${suffix}`, `Second ${suffix}`]);
  expect(await storedTask(ownerPage, moved)).toMatchObject({ status: "in_review", repositoryId: api.id });
});

test("a card that is dropped on another lane stays where it was", async ({ ownerPage }) => {
  const api = await addRepository(ownerPage, "API");
  const web = await addRepository(ownerPage, "Web");
  const suffix = stamp();
  const id = await addTask(ownerPage, `Staying ${suffix}`, "todo", api);
  await addTask(ownerPage, `Foreign ${suffix}`, "in_progress", web);
  await openLanes(ownerPage);
  const requests: string[] = [];
  ownerPage.on("request", (request) => {
    if (request.method() === "PATCH") requests.push(request.url());
  });
  const from = (await card(ownerPage, `Staying ${suffix}`).boundingBox())!;
  const to = (await card(ownerPage, `Foreign ${suffix}`).boundingBox())!;
  await ownerPage.mouse.move(from.x + 40, from.y + 20);
  await ownerPage.mouse.down();
  await ownerPage.mouse.move(from.x + 60, from.y + 30, { steps: 4 });
  await ownerPage.mouse.move(to.x + 40, to.y + 20, { steps: 20 });
  await expect(ownerPage.getByText(`"Staying ${suffix}" is outside its lane, ${api.name}.`)).toBeAttached();
  await expect(lane(ownerPage, web.name)).toHaveClass(/opacity-40/);
  await expect(lane(ownerPage, api.name)).not.toHaveClass(/opacity-40/);
  await ownerPage.mouse.up();
  await expect(lane(ownerPage, web.name)).not.toHaveClass(/opacity-40/);
  await expect(ownerPage.getByText(`"Staying ${suffix}" was dropped outside its lane, ${api.name}, and stays where it was.`)).toBeAttached();
  await expect(cell(ownerPage, "To Do", api.name)).toContainText(`Staying ${suffix}`);
  expect(requests).toEqual([]);
  expect(await storedTask(ownerPage, id)).toMatchObject({ status: "todo", repositoryId: api.id });
});

test("the keyboard moves a card along its lane and never into the next lane", async ({ ownerPage }) => {
  const api = await addRepository(ownerPage, "API");
  const web = await addRepository(ownerPage, "Web");
  const suffix = stamp();
  const id = await addTask(ownerPage, `Typed ${suffix}`, "todo", api);
  await addTask(ownerPage, `Foreign ${suffix}`, "todo", web);
  await openLanes(ownerPage);
  await grip(ownerPage, `Typed ${suffix}`).focus();
  await ownerPage.keyboard.press("Space");
  await expect(ownerPage.getByText(`"Typed ${suffix}" is at its own place in the column To Do of the lane ${api.name}.`)).toBeAttached();
  await ownerPage.waitForTimeout(UNTIL_THE_DRAG_HEARS_KEYS_MS);
  await ownerPage.keyboard.press("ArrowDown");
  await ownerPage.waitForTimeout(300);
  await expect(ownerPage.getByText(`"Typed ${suffix}" is at its own place in the column To Do of the lane ${api.name}.`)).toBeAttached();
  await expect(ownerPage.getByText(`is over "Foreign ${suffix}"`)).toHaveCount(0);
  await ownerPage.keyboard.press("ArrowRight");
  await expect(ownerPage.getByText(`"Typed ${suffix}" is over the column In Progress of the lane ${api.name}.`)).toBeAttached();
  await ownerPage.keyboard.press("Space");
  await expect(cell(ownerPage, "In Progress", api.name)).toContainText(`Typed ${suffix}`);
  await expect.poll(async () => storedTask(ownerPage, id)).toMatchObject({ status: "in_progress", repositoryId: api.id });
});
