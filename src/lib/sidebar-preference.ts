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

export function isSidebarShortcut(event: {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}): boolean {
  return (
    event.key.toLowerCase() === "b" && (event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey
  );
}
