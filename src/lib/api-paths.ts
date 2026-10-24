/** Where a project's data lives, in URLs. Slugs are validated server-side but encoded anyway. */
export interface ProjectScope {
  agencySlug: string;
  projectSlug: string;
}

const seg = (value: string) => encodeURIComponent(value);

export const projectApi = (scope: ProjectScope): string =>
  `/api/${seg(scope.agencySlug)}/${seg(scope.projectSlug)}`;

export const taskApi = (scope: ProjectScope, taskId: string): string =>
  `${projectApi(scope)}/tasks/${seg(taskId)}`;

export const attachmentFileUrl = (scope: ProjectScope, taskId: string, attachmentId: string): string =>
  `${taskApi(scope, taskId)}/attachments/${seg(attachmentId)}/file`;

/** The board page, or the board with one task open. */
export const taskPageUrl = (scope: ProjectScope, taskId: string | null): string =>
  taskId === null
    ? `/${seg(scope.agencySlug)}/${seg(scope.projectSlug)}`
    : `/${seg(scope.agencySlug)}/${seg(scope.projectSlug)}/tasks/${seg(taskId)}`;
