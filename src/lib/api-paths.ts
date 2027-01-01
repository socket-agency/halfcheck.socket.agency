/** Where a project's data lives, in URLs. Slugs are validated server-side but encoded anyway. */
export interface ProjectScope {
  agencySlug: string;
  projectSlug: string;
}

const seg = (value: string) => encodeURIComponent(value);

export const projectApi = (scope: ProjectScope): string =>
  `/api/${seg(scope.agencySlug)}/${seg(scope.projectSlug)}`;

export const allTasksApi = (agencySlug: string): string => `/api/${seg(agencySlug)}/all-tasks`;

export const changesApi = (agencySlug: string): string => `/api/${seg(agencySlug)}/events`;

export const workspaceApi = (agencySlug: string): string => `/api/${seg(agencySlug)}/workspace`;

export const dashboardApi = (agencySlug: string): string => `/api/${seg(agencySlug)}/dashboard`;

export const taskApi = (scope: ProjectScope, taskId: string): string =>
  `${projectApi(scope)}/tasks/${seg(taskId)}`;

export const attachmentFileUrl = (scope: ProjectScope, taskId: string, attachmentId: string): string =>
  `${taskApi(scope, taskId)}/attachments/${seg(attachmentId)}/file`;

export type PageSearchParams = Record<string, string | string[] | undefined>;

/** A page of the project: the board itself, or a page below it, with the search parameters kept. */
export function projectPageUrl(scope: ProjectScope, below: readonly string[] = [], searchParams: PageSearchParams = {}): string {
  const path = [scope.agencySlug, scope.projectSlug, ...below].map(seg).join("/");
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(searchParams)) {
    for (const item of value === undefined ? [] : [value].flat()) query.append(key, item);
  }
  return query.size > 0 ? `/${path}?${query}` : `/${path}`;
}

/** The board page, or the board with one task open. */
export const taskPageUrl = (scope: ProjectScope, taskId: string | null): string =>
  taskId === null
    ? `/${seg(scope.agencySlug)}/${seg(scope.projectSlug)}`
    : `/${seg(scope.agencySlug)}/${seg(scope.projectSlug)}/tasks/${seg(taskId)}`;
