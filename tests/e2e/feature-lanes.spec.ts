import { devices, type Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { dragTo, stamp } from "./helpers";
import { storageStatePath } from "./users";

const PHONE = { width: 390, height: 844 };
const WIDE = { width: 2100, height: 1000 };
const BOARD = "/acme/website-redesign";
const API = `/api${BOARD}`;

interface Named {
  id: string;
  name: string;
}

type Group = "features" | "repositories";

const viewSwitch = (page: Page) => page.getByRole("radiogroup", { name: "View of the board" });
const viewButton = (page: Page, name: "Columns" | "Lanes" | "By feature") => viewSwitch(page).getByRole("radio", { name });
const lane = (page: Page, name: string) => page.getByRole("region", { name });
const cell = (page: Page, status: string, feature: string) => page.getByRole("group", { name: `${status}, ${feature}` });
const cardsOf = (page: Page, status: string, feature: string) => cell(page, status, feature).locator("[data-open-task]");
const card = (page: Page, title: string) => page.getByRole("button", { name: new RegExp(`^${title}`) });
const laneNames = (page: Page) => page.getByRole("main").getByRole("region").getByRole("heading", { level: 2 });
const plus = (page: Page, place: string) => page.getByRole("button", { name: `New task in ${place}` });

async function listed(page: Page, group: Group | "tasks"): Promise<string[]> {
  const answer = await (await page.request.get(`${API}/${group}`)).json();
  return answer[group].map(({ id }: { id: string }) => id);
}

async function add(page: Page, group: Group, name: string): Promise<Named> {
  const answer = await page.request.post(`${API}/${group}`, { data: { name: `${name} ${stamp()}` } });
  expect(answer.ok()).toBe(true);
  const body = await answer.json();
  return body.feature ?? body.repository;
}

async function finish(page: Page, feature: Named, finished = true) {
  expect((await page.request.patch(`${API}/features/${feature.id}`, { data: { finished } })).ok()).toBe(true);
}

async function addTask(page: Page, title: string, status: string, fields: { featureId?: string; repositoryId?: string } = {}): Promise<string> {
  const answer = await page.request.post(`${API}/tasks`, { data: { title, status, place: "bottom", ...fields } });
  expect(answer.ok()).toBe(true);
  return (await answer.json()).task.id;
}

async function storedTask(page: Page, id: string) {
  return (await (await page.request.get(`${API}/tasks/${id}`)).json()).task;
}

async function storedTaskNamed(page: Page, title: string) {
  const { tasks } = await (await page.request.get(`${API}/tasks`)).json();
  return tasks.find((task: { title: string }) => task.title === title);
}

async function openByFeature(page: Page, address = BOARD) {
  await page.goto(address);
  await viewButton(page, "By feature").click();
  await expect(viewButton(page, "By feature")).toBeChecked();
}

const groups = ["tasks", "features", "repositories"] as const;
const before = new Map<string, string[]>();

test.beforeEach(async ({ ownerPage }) => {
  for (const group of groups) before.set(group, await listed(ownerPage, group));
});

test.afterEach(async ({ ownerPage }) => {
  for (const group of groups) {
    const added = (await listed(ownerPage, group)).filter((id) => !before.get(group)?.includes(id));
    for (const id of added) expect((await ownerPage.request.delete(`${API}/${group}/${id}`)).ok()).toBe(true);
  }
});

test("the switch offers the view by feature on every project, and the choice survives the end of the last feature", async ({ ownerPage }) => {
  await ownerPage.goto(BOARD);
  await expect(viewSwitch(ownerPage).getByRole("radio")).toHaveText(["Columns", "By feature"]);
  await expect(viewButton(ownerPage, "Columns")).toBeChecked();
  await viewButton(ownerPage, "Columns").focus();
  await ownerPage.keyboard.press("ArrowRight");
  await expect(viewButton(ownerPage, "By feature")).toBeFocused();
  await expect(viewButton(ownerPage, "By feature")).toBeChecked();
  await expect(ownerPage.getByText("A feature groups the tasks of one piece of work").last()).toBeVisible();

  const feature = await add(ownerPage, "features", "Checkout");
  await add(ownerPage, "repositories", "API");
  await ownerPage.reload();
  await expect(viewSwitch(ownerPage).getByRole("radio")).toHaveText(["Columns", "Lanes", "By feature"]);
  await expect(lane(ownerPage, feature.name)).toBeVisible();

  await finish(ownerPage, feature);
  await ownerPage.reload();
  await expect(viewButton(ownerPage, "By feature")).toBeChecked();
  await expect(laneNames(ownerPage)).toContainText(["No feature"]);
});

test("a project without an open feature explains what a feature is, above the tasks that have none", async ({ ownerPage, clientPage }) => {
  const intro = (page: Page) => page.getByRole("note", { name: "About features" });
  await openByFeature(clientPage);
  await expect(intro(clientPage)).toContainText("No features yet");
  await expect(intro(clientPage)).toContainText("An agency owner or a manager of the project can add a feature.");
  await expect(laneNames(clientPage)).toHaveText([/^No feature/]);

  await openByFeature(ownerPage);
  await expect(intro(ownerPage)).toContainText("No features yet");
  await expect(intro(ownerPage)).not.toContainText("can add a feature");

  const feature = await add(ownerPage, "features", "Checkout");
  await expect(lane(ownerPage, feature.name)).toBeVisible();
  await expect(intro(ownerPage)).toHaveCount(0);
  await finish(ownerPage, feature);
  await expect(intro(ownerPage)).toContainText("No open features");
});

test("a project without features and without tasks shows only the explanation", async ({ ownerPage }) => {
  const slug = `empty-${stamp()}`;
  expect((await ownerPage.request.post("/api/acme/projects", { data: { name: slug, slug } })).ok()).toBe(true);
  await openByFeature(ownerPage, `/acme/${slug}`);
  await expect(ownerPage.getByText("No features yet")).toBeVisible();
  await expect(laneNames(ownerPage)).toHaveCount(0);
  expect((await ownerPage.request.delete(`/api/acme/projects/${slug}`)).ok()).toBe(true);
});

test("a person who chose the view by feature does not see the columns first", async ({ ownerPage }) => {
  await openByFeature(ownerPage);
  await ownerPage.route("**/_next/static/**/*.js", (route) => route.abort());
  const backlog = ownerPage.locator("#column-backlog");

  await ownerPage.reload();
  await expect(ownerPage.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(backlog).toBeAttached();
  await expect(backlog).toBeHidden();
});

test("there is one lane per open feature in the order of the list, and a finished feature has none", async ({ ownerPage }) => {
  const later = await add(ownerPage, "features", "Zebra");
  const finished = await add(ownerPage, "features", "Old login");
  const sooner = await add(ownerPage, "features", "Apple");
  const api = await add(ownerPage, "repositories", "API");
  const suffix = stamp();
  await addTask(ownerPage, `Across ${suffix}`, "todo", { featureId: later.id, repositoryId: api.id });
  await addTask(ownerPage, `Finished work ${suffix}`, "done", { featureId: finished.id });
  await addTask(ownerPage, `Loose ${suffix}`, "in_progress");
  await finish(ownerPage, finished);

  await openByFeature(ownerPage);
  await expect(laneNames(ownerPage)).toContainText([later.name, sooner.name, "No feature"]);
  await expect(laneNames(ownerPage)).toHaveCount(3);
  await expect(cell(ownerPage, "To Do", later.name)).toContainText(`Across ${suffix}`);
  await expect(cell(ownerPage, "In Progress", "No feature")).toContainText(`Loose ${suffix}`);
  await expect(card(ownerPage, `Across ${suffix}`)).toContainText(api.name);
  await expect(card(ownerPage, `Across ${suffix}`)).not.toContainText(later.name);
  await expect(card(ownerPage, `Finished work ${suffix}`)).toHaveCount(0);

  await ownerPage.getByLabel("Search tasks").fill(suffix);
  const doneHeader = ownerPage.getByRole("heading", { name: "Done", exact: true }).locator("xpath=../..");
  const leftOut = ownerPage.getByText("of a finished feature is not shown here");
  await expect(doneHeader).toContainText("0");
  await expect(leftOut).toHaveText("1 task of a finished feature is not shown here. It is in the Columns view.");
  await viewButton(ownerPage, "Lanes").click();
  await expect(leftOut).toHaveCount(0);
  await expect(card(ownerPage, `Finished work ${suffix}`)).toContainText(finished.name);
  await expect(card(ownerPage, `Across ${suffix}`)).toContainText(later.name);
  await expect(card(ownerPage, `Across ${suffix}`)).not.toContainText(api.name);
  await expect(doneHeader).toContainText("1");

  await openByFeature(ownerPage, `${BOARD}?featureId=${later.id}`);
  await expect(laneNames(ownerPage)).toContainText([later.name]);
  await expect(laneNames(ownerPage)).toHaveCount(1);
  await expect(leftOut).toHaveCount(0);

  await openByFeature(ownerPage, `${BOARD}?featureId=${finished.id}`);
  await expect(laneNames(ownerPage)).toHaveCount(0);
  await expect(ownerPage.getByText("The filter names only finished features, which have no row here.")).toBeVisible();
  await expect(leftOut).toHaveCount(0);
});

test("a drag changes the status and the place of a card inside its lane, and never its feature", async ({ ownerPage }) => {
  const checkout = await add(ownerPage, "features", "Checkout");
  const login = await add(ownerPage, "features", "Login");
  const suffix = stamp();
  await addTask(ownerPage, `First ${suffix}`, "in_progress", { featureId: checkout.id });
  await addTask(ownerPage, `Foreign ${suffix}`, "in_progress", { featureId: login.id });
  await addTask(ownerPage, `Second ${suffix}`, "in_progress", { featureId: checkout.id });
  const moved = await addTask(ownerPage, `Moved ${suffix}`, "todo", { featureId: checkout.id });
  await ownerPage.setViewportSize(WIDE);
  await openByFeature(ownerPage);
  const inProgress = cardsOf(ownerPage, "In Progress", checkout.name);

  await dragTo(ownerPage, card(ownerPage, `Moved ${suffix}`), card(ownerPage, `Second ${suffix}`), { y: -20 });
  await expect(inProgress).toContainText([`First ${suffix}`, `Moved ${suffix}`, `Second ${suffix}`]);
  await expect(ownerPage.getByText(new RegExp(`"Moved ${suffix}" was dropped at .* of the lane ${checkout.name}`))).toBeAttached();
  expect(await storedTask(ownerPage, moved)).toMatchObject({ status: "in_progress", featureId: checkout.id });

  const moves: string[] = [];
  ownerPage.on("request", (request) => {
    if (request.method() === "PATCH") moves.push(request.url());
  });
  const from = (await card(ownerPage, `Moved ${suffix}`).boundingBox())!;
  const to = (await card(ownerPage, `Foreign ${suffix}`).boundingBox())!;
  await ownerPage.mouse.move(from.x + 40, from.y + 20);
  await ownerPage.mouse.down();
  await ownerPage.mouse.move(from.x + 60, from.y + 30, { steps: 4 });
  await ownerPage.mouse.move(to.x + 40, to.y + 20, { steps: 20 });
  await expect(ownerPage.getByText(`"Moved ${suffix}" is outside its lane, ${checkout.name}.`)).toBeAttached();
  await expect(lane(ownerPage, login.name)).toHaveClass(/opacity-40/);
  await expect(lane(ownerPage, checkout.name)).not.toHaveClass(/opacity-40/);
  await ownerPage.mouse.up();
  await expect(inProgress).toContainText([`First ${suffix}`, `Moved ${suffix}`, `Second ${suffix}`]);
  expect(moves).toEqual([]);
  expect(await storedTask(ownerPage, moved)).toMatchObject({ status: "in_progress", featureId: checkout.id });
});

test("a new task under a cell gets the feature of its lane and no repository, and in a lane of a repository no feature", async ({ ownerPage }) => {
  const checkout = await add(ownerPage, "features", "Checkout");
  const api = await add(ownerPage, "repositories", "API");
  const suffix = stamp();
  await openByFeature(ownerPage);

  await plus(ownerPage, `To Do, ${checkout.name}`).click();
  await ownerPage.keyboard.type(`For the checkout ${suffix}`);
  await ownerPage.keyboard.press("Shift+Enter");
  await expect(cardsOf(ownerPage, "To Do", checkout.name)).toContainText([`For the checkout ${suffix}`]);
  expect(await storedTaskNamed(ownerPage, `For the checkout ${suffix}`)).toMatchObject({ featureId: checkout.id, repositoryId: null });
  await ownerPage.keyboard.press("Escape");

  await plus(ownerPage, "In Progress, No feature").click();
  await ownerPage.keyboard.type(`For nothing ${suffix}`);
  await ownerPage.keyboard.press("Shift+Enter");
  await expect(cardsOf(ownerPage, "In Progress", "No feature").last()).toContainText(`For nothing ${suffix}`);
  await ownerPage.keyboard.press("Escape");

  await viewButton(ownerPage, "Lanes").click();
  await plus(ownerPage, `To Do, ${api.name}`).click();
  await ownerPage.keyboard.type(`For the API ${suffix}`);
  await ownerPage.keyboard.press("Shift+Enter");
  await expect(cardsOf(ownerPage, "To Do", api.name)).toContainText([`For the API ${suffix}`]);
  expect(await storedTaskNamed(ownerPage, `For the API ${suffix}`)).toMatchObject({ featureId: null, repositoryId: api.id });
});

test("a collapsed feature stays collapsed after a reload, and General in the other view stays open", async ({ ownerPage }) => {
  const checkout = await add(ownerPage, "features", "Checkout");
  await add(ownerPage, "repositories", "API");
  await openByFeature(ownerPage);
  const toggle = (name: string) => lane(ownerPage, name).getByRole("heading").getByRole("button");

  await toggle("No feature").click();
  await toggle(checkout.name).click();
  await expect(toggle(checkout.name)).toHaveAttribute("aria-expanded", "false");
  await ownerPage.reload();
  await expect(toggle(checkout.name)).toHaveAttribute("aria-expanded", "false");
  await expect(toggle("No feature")).toHaveAttribute("aria-expanded", "false");
  await expect(cell(ownerPage, "To Do", checkout.name)).toBeHidden();

  await viewButton(ownerPage, "Lanes").click();
  await expect(toggle("General")).toHaveAttribute("aria-expanded", "true");
});

test("the board header with all three views, and the note in place of the lanes, fit a phone", async ({ browser, ownerPage }) => {
  await add(ownerPage, "features", `Checkout ${"with a long name ".repeat(2)}`);
  const finished = await add(ownerPage, "features", "Old login");
  await finish(ownerPage, finished);
  await add(ownerPage, "repositories", "API");
  const context = await browser.newContext({ ...devices["Pixel 7"], viewport: PHONE, storageState: storageStatePath("owner") });
  const page = await context.newPage();
  await openByFeature(page);
  expect(await page.evaluate(() => [...document.querySelectorAll("html, main")].some((element) => element.scrollWidth > element.clientWidth))).toBe(false);
  await expect(viewButton(page, "Columns")).toBeInViewport({ ratio: 1 });
  await expect(viewButton(page, "By feature")).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("button", { name: "New task", exact: true })).toBeInViewport({ ratio: 1 });
  await openByFeature(page, `${BOARD}?featureId=${finished.id}`);
  await expect(page.getByText("The filter names only finished features")).toBeInViewport({ ratio: 1 });
  await context.close();
});

test("a new task on a board that is filtered to one open feature gets that feature", async ({ ownerPage }) => {
  const checkout = await add(ownerPage, "features", "Checkout");
  const suffix = stamp();
  const picker = ownerPage.getByRole("dialog", { name: "New task" }).getByRole("combobox", { name: "Feature" });
  await ownerPage.goto(`${BOARD}?featureId=${checkout.id}`);

  await plus(ownerPage, "To Do").click();
  await ownerPage.keyboard.type(`In the column ${suffix}`);
  await ownerPage.keyboard.press("Shift+Enter");
  await expect(card(ownerPage, `In the column ${suffix}`)).toBeVisible();
  expect(await storedTaskNamed(ownerPage, `In the column ${suffix}`)).toMatchObject({ featureId: checkout.id });
  await ownerPage.keyboard.press("Escape");

  await ownerPage.getByRole("button", { name: "New task", exact: true }).click();
  await expect(picker).toContainText(checkout.name);
  await ownerPage.getByLabel("Task title").fill(`In the composer ${suffix}`);
  await ownerPage.getByRole("button", { name: "Create", exact: true }).click();
  await expect(ownerPage.getByRole("dialog", { name: `In the composer ${suffix}` }).getByRole("combobox", { name: "Feature" })).toContainText(checkout.name);
});

test("a new task on a board that is filtered to a finished feature, or to several, starts without a feature", async ({ ownerPage }) => {
  const finished = await add(ownerPage, "features", "Old login");
  const checkout = await add(ownerPage, "features", "Checkout");
  await finish(ownerPage, finished);
  const suffix = stamp();
  const picker = ownerPage.getByRole("dialog", { name: "New task" }).getByRole("combobox", { name: "Feature" });

  await ownerPage.goto(`${BOARD}?featureId=${finished.id}`);
  await plus(ownerPage, "To Do").click();
  await ownerPage.keyboard.type(`After the end ${suffix}`);
  await ownerPage.keyboard.press("Shift+Enter");
  await expect(ownerPage.getByText("The filters hide it on this board.")).toBeVisible();
  expect(await storedTaskNamed(ownerPage, `After the end ${suffix}`)).toMatchObject({ featureId: null });

  await ownerPage.goto(`${BOARD}?featureId=${finished.id},${checkout.id}`);
  await ownerPage.getByRole("button", { name: "New task", exact: true }).click();
  await expect(picker).toContainText("No feature");
});
