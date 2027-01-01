import { devices, type Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { stamp } from "./helpers";
import { storageStatePath } from "./users";

const PHONE = { width: 390, height: 844 };
const BOARD = "/acme/website-redesign";
const API = `/api${BOARD}`;
const COMFORTABLE_TOUCH_PX = 40;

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

async function openLanes(page: Page, address = BOARD) {
  await page.goto(address);
  await viewButton(page, "Lanes").click();
  await expect(viewButton(page, "Lanes")).toBeChecked();
}

test.afterEach(async ({ ownerPage }) => {
  const { repositories } = await (await ownerPage.request.get(`${API}/repositories`)).json();
  for (const { id } of repositories) expect((await ownerPage.request.delete(`${API}/repositories/${id}`)).ok()).toBe(true);
});

test("the switch appears with the first repository, and its choice stays after a reload without going into the address", async ({ ownerPage }) => {
  await ownerPage.goto(BOARD);
  await expect(ownerPage.getByRole("region", { name: "Backlog" })).toBeVisible();
  await expect(ownerPage.getByRole("radiogroup")).toHaveCount(0);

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
