"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  BarChart3,
  KeyRound,
  ListChecks,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Settings,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { SignOutButton } from "@/components/sign-out-button";
import { UserAvatar } from "@/components/user-avatar";
import { useCurrentUser } from "@/components/user-provider";
import { Wordmark } from "@/components/wordmark";
import {
  canCreateProject,
  canManageAgency,
  canManageApiKeys,
  canEditProject,
  canManageProjectMembers,
  canViewDashboard,
  isAgencyStaff,
} from "@/lib/permissions";
import { OwnProjectMark } from "@/components/own-project-mark";
import { RepositoryLabel } from "@/components/repository-tag";
import { projectPageUrl } from "@/lib/api-paths";
import { projectColor } from "@/lib/project-color";
import { repositoryEntries, selectedRepository } from "@/lib/repository-view";
import { parseTaskFilters } from "@/lib/task-filters";
import { cn } from "@/lib/utils";
import type { WorkspaceProject } from "@/lib/workspace-value";
import { AgencySwitcher } from "./agency-switcher";
import { CreateProjectDialog } from "./create-project-dialog";
import { useWorkspace } from "./workspace-provider";

function NavLink({
  href,
  exact = false,
  isActive,
  className,
  children,
}: {
  href: string;
  exact?: boolean;
  /** Overrides the prefix match, for a parent link whose children have links of their own. */
  isActive?: (pathname: string) => boolean;
  className?: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const active = isActive
    ? isActive(pathname)
    : exact
      ? pathname === href
      : pathname === href || pathname.startsWith(`${href}/`);
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex min-w-0 items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-sm outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50",
        active
          ? "bg-primary/10 font-medium text-primary"
          : "text-muted-foreground hover:bg-accent hover:text-foreground",
        className,
      )}
    >
      {children}
    </Link>
  );
}

function ProjectLink({
  agencySlug,
  project,
  own = false,
}: {
  agencySlug: string;
  project: WorkspaceProject;
  own?: boolean;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const base = `/${agencySlug}/${project.slug}`;
  const membersHref = `${base}/members`;
  const settingsHref = `${base}/settings`;
  const inside = pathname === base || pathname.startsWith(`${base}/`);
  const onSubPage = [membersHref, settingsHref].some(
    (href) => pathname === href || pathname.startsWith(`${href}/`),
  );
  const onBoard = inside && !onSubPage;
  const repositories = repositoryEntries(project.repositories);
  const current = onBoard ? selectedRepository(parseTaskFilters(searchParams).repositoryId, project.repositories) : null;
  const showMembers = inside && canManageProjectMembers(project.role);
  const showSettings = inside && canEditProject(project.role);
  return (
    <>
      <NavLink href={base} isActive={() => onBoard && current === null}>
        {own ? (
          <OwnProjectMark className="-mx-px size-2.5" />
        ) : (
          <span
            aria-hidden
            className="size-2 shrink-0 rounded-full"
            style={{ backgroundColor: projectColor(project.slug) }}
          />
        )}
        <span
          className={cn(
            "truncate",
            project.status === "archived" &&
              "line-through decoration-muted-foreground/60",
          )}
        >
          {project.name}
        </span>
      </NavLink>
      {repositories.length > 0 || showMembers || showSettings ? (
        <div className="ml-4 space-y-0.5 border-l border-border pl-2">
          {repositories.length > 0 ? (
            <div role="group" aria-label={`Repositories of ${project.name}`}>
              {repositories.map((repository) => (
                <NavLink
                  key={repository.id}
                  href={projectPageUrl({ agencySlug, projectSlug: project.slug }, [], { repositoryId: repository.id })}
                  isActive={() => current?.id === repository.id}
                  className="py-1 text-xs pointer-coarse:py-2"
                >
                  <RepositoryLabel repository={repository} />
                </NavLink>
              ))}
            </div>
          ) : null}
          {showMembers ? (
            <NavLink href={membersHref}>
              <Users aria-hidden className="size-3.5" strokeWidth={1.75} />
              Members
            </NavLink>
          ) : null}
          {showSettings ? (
            <NavLink href={settingsHref}>
              <Settings aria-hidden className="size-3.5" strokeWidth={1.75} />
              Settings
            </NavLink>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

function RailLink({
  href,
  label,
  exact = false,
  children,
}: {
  href: string;
  label: string;
  exact?: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const active = exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Link
            href={href}
            aria-label={label}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex size-8 shrink-0 items-center justify-center rounded-lg outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50",
              active ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-accent hover:text-foreground",
            )}
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  );
}

export function SidebarRail({ onShow, showHint }: { onShow: () => void; showHint: string }) {
  const user = useCurrentUser();
  const { agency, role, projects, ownProjectSlug } = useWorkspace();
  const base = `/${agency.slug}`;
  const active = projects.filter((project) => project.status === "active");
  const ownProject = active.find((project) => project.slug === ownProjectSlug);
  const others = active.filter((project) => project !== ownProject);

  return (
    <div className="flex h-full min-h-0 flex-col items-center">
      <div className="pt-3 pb-2">
        <Tooltip>
          <TooltipTrigger render={
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Show sidebar"
                aria-keyshortcuts="Meta+B Control+B"
                data-sidebar-toggle
                onClick={onShow}
              />
            }>
            <PanelLeftOpen />
          </TooltipTrigger>
          <TooltipContent side="right">{showHint}</TooltipContent>
        </Tooltip>
      </div>
      <nav aria-label="Agency" className="flex min-h-0 w-full flex-1 flex-col items-center gap-0.5 overflow-y-auto py-2">
        {canViewDashboard(role) ? (
          <>
            <RailLink href={base} label="Dashboard" exact>
              <BarChart3 aria-hidden className="size-4" strokeWidth={1.75} />
            </RailLink>
            <RailLink href={`${base}/all-tasks`} label="All tasks">
              <ListChecks aria-hidden className="size-4" strokeWidth={1.75} />
            </RailLink>
          </>
        ) : null}
        {canViewDashboard(role) && canManageAgency(role) ? (
          <RailLink href={`${base}/members`} label="Members">
            <Users aria-hidden className="size-4" strokeWidth={1.75} />
          </RailLink>
        ) : null}
        {canManageApiKeys(role, agency.allowClientApiKeys) ? (
          <RailLink href={`${base}/api-keys`} label="API keys">
            <KeyRound aria-hidden className="size-4" strokeWidth={1.75} />
          </RailLink>
        ) : null}
        {canViewDashboard(role) && canManageAgency(role) ? (
          <RailLink href={`${base}/settings`} label="Settings">
            <Settings aria-hidden className="size-4" strokeWidth={1.75} />
          </RailLink>
        ) : null}
        {active.length > 0 ? <div aria-hidden className="my-2 h-px w-5 shrink-0 bg-border" /> : null}
        {ownProject ? (
          <RailLink href={`${base}/${ownProject.slug}`} label={`${ownProject.name} (this app)`}>
            <OwnProjectMark className="size-3" />
          </RailLink>
        ) : null}
        {others.map((project) => (
          <RailLink key={project.id} href={`${base}/${project.slug}`} label={project.name}>
            <span
              aria-hidden
              className="size-2.5 rounded-full"
              style={{ backgroundColor: projectColor(project.slug) }}
            />
          </RailLink>
        ))}
      </nav>
      <div className="border-t border-border py-3">
        <RailLink href="/account" label={`${user.name}: account`}>
          <UserAvatar name={user.name} avatarUrl={user.avatarUrl} size="sm" />
        </RailLink>
      </div>
    </div>
  );
}

/** The agency navigation. Rendered in the fixed column on wide screens and inside a sheet on narrow ones. */
export function Sidebar({ onHide, hideHint }: { onHide?: () => void; hideHint?: string }) {
  const user = useCurrentUser();
  const { agency, role, projects, ownProjectSlug } = useWorkspace();
  const staff = isAgencyStaff(role);
  const everyActive = projects.filter((project) => project.status === "active");
  const ownProject = everyActive.find((project) => project.slug === ownProjectSlug);
  const active = everyActive.filter((project) => project !== ownProject);
  const archived = projects.filter((project) => project.status === "archived");

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="space-y-3 px-3 pt-4">
        <div className="flex items-center justify-between gap-2">
          <Link
            href="/"
            className="inline-block rounded-md px-2 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <Wordmark className="text-base" />
          </Link>
          {onHide ? (
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Hide sidebar"
                    aria-keyshortcuts="Meta+B Control+B"
                    data-sidebar-toggle
                    onClick={onHide}
                  />
                }
              >
                <PanelLeftClose />
              </TooltipTrigger>
              <TooltipContent side="right">{hideHint}</TooltipContent>
            </Tooltip>
          ) : null}
        </div>
        <AgencySwitcher />
      </div>

      <nav
        aria-label="Agency"
        className="min-h-0 flex-1 overflow-y-auto px-3 py-4"
      >
        {canViewDashboard(role) ? (
          <div className="space-y-0.5">
            <NavLink href={`/${agency.slug}`} exact>
              <BarChart3 aria-hidden className="size-4" strokeWidth={1.75} />
              Dashboard
            </NavLink>
            <NavLink href={`/${agency.slug}/all-tasks`}>
              <ListChecks aria-hidden className="size-4" strokeWidth={1.75} />
              All tasks
            </NavLink>
            {canManageAgency(role) ? (
              <NavLink href={`/${agency.slug}/members`}>
                <Users aria-hidden className="size-4" strokeWidth={1.75} />
                Members
              </NavLink>
            ) : null}
            {canManageApiKeys(role, agency.allowClientApiKeys) ? (
              <NavLink href={`/${agency.slug}/api-keys`}>
                <KeyRound aria-hidden className="size-4" strokeWidth={1.75} />
                API keys
              </NavLink>
            ) : null}
            {canManageAgency(role) ? (
              <NavLink href={`/${agency.slug}/settings`}>
                <Settings aria-hidden className="size-4" strokeWidth={1.75} />
                Settings
              </NavLink>
            ) : null}
          </div>
        ) : null}

        {ownProject ? (
          <div
            role="group"
            aria-labelledby="sidebar-own-project"
            className={cn("space-y-0.5", canViewDashboard(role) && "mt-6")}
          >
            <p
              id="sidebar-own-project"
              className="px-2.5 pb-1 text-xs font-medium text-muted-foreground"
            >
              This app
            </p>
            <ProjectLink agencySlug={agency.slug} project={ownProject} own />
          </div>
        ) : null}

        <div
          role="group"
          aria-labelledby="sidebar-projects"
          className={cn("space-y-0.5", (canViewDashboard(role) || ownProject) && "mt-6")}
        >
          <div className="flex items-center justify-between px-2.5 pb-1">
            <p
              id="sidebar-projects"
              className="text-xs font-medium text-muted-foreground"
            >
              {staff ? "Projects" : "My projects"}
            </p>
            {canCreateProject(role) ? (
              <CreateProjectDialog
                trigger={
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label="New project"
                    className="text-muted-foreground"
                  />
                }
              >
                <Plus />
              </CreateProjectDialog>
            ) : !staff ? (
              <Badge variant="outline">Client</Badge>
            ) : null}
          </div>
          {projects.length === 0 ? (
            <p className="px-2.5 py-1.5 text-sm text-muted-foreground">
              No projects yet.
            </p>
          ) : null}
          {active.map((project) => (
            <ProjectLink
              key={project.id}
              agencySlug={agency.slug}
              project={project}
            />
          ))}
          {archived.length > 0 ? (
            <details className="pt-2">
              <summary className="cursor-pointer px-2.5 py-1 text-xs text-muted-foreground hover:text-foreground">
                Archived ({archived.length})
              </summary>
              {archived.map((project) => (
                <ProjectLink
                  key={project.id}
                  agencySlug={agency.slug}
                  project={project}
                />
              ))}
            </details>
          ) : null}
          {!staff && canManageApiKeys(role, agency.allowClientApiKeys) ? (
            <div className="pt-4">
              <NavLink href={`/${agency.slug}/api-keys`}>
                <KeyRound aria-hidden className="size-4" strokeWidth={1.75} />
                API keys
              </NavLink>
            </div>
          ) : null}
        </div>
      </nav>

      <div className="flex items-center gap-2 border-t border-border px-3 py-3">
        <Link
          href="/account"
          className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg px-2 py-1.5 outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <UserAvatar name={user.name} avatarUrl={user.avatarUrl} size="sm" />
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium">
              {user.name}
            </span>
            <span className="block truncate text-xs text-muted-foreground">
              Account
            </span>
          </span>
        </Link>
        <SignOutButton className="shrink-0 px-2" />
      </div>
    </div>
  );
}
