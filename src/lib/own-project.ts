const LOCAL_HOSTNAMES = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function ownProjectSlug(appUrl: string | undefined): string | null {
  if (!appUrl) return null;
  let hostname: string;
  try {
    hostname = new URL(appUrl).hostname.toLowerCase();
  } catch {
    return null;
  }
  if (!hostname || LOCAL_HOSTNAMES.has(hostname)) return null;
  return hostname.replaceAll(".", "-");
}

export function ownProjectFirst<T extends { slug: string }>(projects: readonly T[], ownSlug: string | null): T[] {
  const own = projects.filter((project) => project.slug === ownSlug);
  return [...own, ...projects.filter((project) => project.slug !== ownSlug)];
}
