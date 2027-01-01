import type { Locator, Page } from "@playwright/test";

/**
 * Drags with the pointer the way dnd-kit's PointerSensor expects: press, exceed the 5px threshold, travel, release.
 * Resolves once the server has saved the move, and after the moment in which dnd-kit swallows the click that follows a drag.
 */
export async function dragTo(page: Page, source: Locator, target: Locator, offset: { x?: number; y?: number } = {}) {
  const from = await source.boundingBox();
  const to = await target.boundingBox();
  if (!from || !to) throw new Error("Drag source or target is not visible");
  const start = { x: from.x + from.width / 2, y: from.y + from.height / 2 };
  const end = { x: to.x + to.width / 2 + (offset.x ?? 0), y: to.y + to.height / 2 + (offset.y ?? 0) };
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + 8, start.y + 8, { steps: 4 });
  await page.mouse.move(end.x, end.y, { steps: 20 });
  await page.waitForTimeout(100);
  const saved = page.waitForResponse(
    (response) => response.request().method() === "PATCH" && new URL(response.url()).pathname.endsWith("/move"),
  );
  await page.mouse.up();
  await saved;
  await page.waitForTimeout(100);
}

export async function refusePush(page: Page) {
  await page.route(
    (url) => url.pathname === "/api/acme/events",
    (route) => route.fulfill({ status: 503, json: { error: "Live updates are not available" } }),
  );
}

export const stamp = () => Date.now().toString(36);
