export const SIDEBAR_COOKIE = "sidebar";

const HIDDEN = "hidden";
const SHOWN = "shown";
const ONE_YEAR_IN_SECONDS = 60 * 60 * 24 * 365;

export function isSidebarHidden(cookieValue: string | undefined): boolean {
  return cookieValue === HIDDEN;
}

export function sidebarCookie(hidden: boolean): string {
  return `${SIDEBAR_COOKIE}=${hidden ? HIDDEN : SHOWN}; path=/; max-age=${ONE_YEAR_IN_SECONDS}; samesite=lax`;
}

export function sidebarHiddenInCookies(cookies: string): boolean {
  const entry = cookies.split(";").map((part) => part.trim().split("=")).find(([name]) => name === SIDEBAR_COOKIE);
  return isSidebarHidden(entry?.[1]);
}

export function isSidebarShortcut(
  event: { key: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean; repeat: boolean },
  { apple }: { apple: boolean },
): boolean {
  const modifier = apple ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
  return event.key.toLowerCase() === "b" && modifier && !event.altKey && !event.shiftKey && !event.repeat;
}
