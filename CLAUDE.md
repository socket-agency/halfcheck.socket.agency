@AGENTS.md

---
description: Project-level instructions for Halfcheck
alwaysApply: true
---

> **MANDATORY: Read `AGENTS.md` before writing ANY code.** This project uses a Next.js version with breaking changes from training data. APIs, conventions, and file structure differ. Always consult `node_modules/next/dist/docs/` for the actual behavior. Skipping this has caused critical misdiagnoses (e.g., `proxy.ts` mistaken for dead code).

# Halfcheck

## Overview
Multi-tenant kanban boards for agencies. An account can belong to many agencies; an agency has many projects; a project has tasks, comments, attachments and an activity log. Agency owners and members are staff and see every project. Managers, contributors and clients are attached to single projects. The assistant (chat) and the MCP server act with the caller's memberships.

## Tech Stack
- **Framework**: Next.js 16 (App Router), React 19, Bun
- **UI**: shadcn/ui (Base UI primitives, `render={<Link/>}` instead of `asChild`) + Tailwind CSS v4, dark only
- **Database**: Neon Postgres via `drizzle-orm/neon-serverless` `Pool` (transactions work), Drizzle ORM
- **Auth**: Argon2id, JWT session cookie carrying `{ userId, tokenVersion }`, Upstash rate limiting
- **AI**: Vercel AI SDK 6 + `@ai-sdk/anthropic`; `src/lib/ai/model.ts` names the models
- **MCP**: `@modelcontextprotocol/sdk`, stateless Streamable HTTP at `/api/mcp`, Bearer API key
- **Files**: Vercel Blob
- **Tests**: Vitest (`tests/unit`, `tests/integration`) on PGlite; Playwright (`tests/e2e`) on a Neon branch

## Architecture
- **URLs are tenant-scoped**: pages at `/[agencySlug]/...` and `/[agencySlug]/[projectSlug]/...`, APIs at `/api/[agencySlug]/...`. Static segments shadow dynamic ones, so slugs are validated against `RESERVED_AGENCY_SLUGS` / `RESERVED_PROJECT_SLUGS` in `src/lib/slugs.ts`.
- **A project's slug can change; an agency's slug cannot.** `updateProject` with a `slug` stores the old slug in `project_former_slugs`, where it stays reserved within the agency (another project cannot take it; the project itself can take it back). Pages answer a former slug with a temporary redirect to the same page (`redirectFromFormerSlug`; never permanent, because the slug can be taken back). REST routes, the assistant and the MCP server resolve a former slug silently (`getProjectBySlug`, `findBySlug` over `ProjectWithRole.formerSlugs`).
- **Route groups**: `(auth)` login; `(global)` agency picker, account, legacy `/tasks/[id]` redirect; `(workspace)/[agencySlug]` everything inside an agency. The legacy single-tenant `(app)` tree is gone.
- **Data layer `src/lib/data/*`**: tenant id is the first argument, every `users` join filters `isDeleted`, every task query uses `notDeleted`, an optional executor last argument runs inside a transaction. Throw `DataError(code)` (`not_found | conflict | forbidden | invalid`); routes map it with `dataErrorResponse`.
- **Shared zod schemas `src/lib/schemas/*`** are used by REST routes, assistant tools and MCP tools, so validation cannot drift between them.
- **Permissions `src/lib/permissions.ts`** are pure functions over `EffectiveRole` (`owner | manager | member | contributor | client`). Pages render `AccessDenied` for a member without the right; non-members get `notFound()` so nothing leaks.
- **Route guards `src/lib/api-auth.ts`**: `requireAuth`, `requireAgencyAccess`, `requireAgencyOwner`, `requireProjectAccess`, `requireTaskAccess`. Route handlers read the session from the request's `cookie` header, never from `next/headers`, so they are testable with a plain `Request`.
- **Server Components** load `getWorkspace(userId, agencySlug)` / `getProject(ws, projectSlug)` from `src/lib/workspace.ts`; client components read them through `WorkspaceProvider` / `ProjectProvider`.
- **Board moves** are `PATCH .../tasks/[id]/move { status, afterId }`: the server computes the position (midpoint, renumbering with 1000-gaps when crowded) so filtered boards cannot corrupt order. The one-click step forward (the pill on a board card, the button joined to the Status select in the open task) takes its target from `nextStatus`, which follows the order of `taskStatuses`; the pill sends a status-only `PATCH`, so the server places the card and a stale board cannot make the move fail; the toast's Undo looks up its place when it is pressed (`wayBack`, `moveBack`). A new task, and a task whose status changes without a named place, goes to the top of its column (`topPosition`, `topOf`); only a drag names a place.
- **"To Deploy"** (`to_deploy`) sits between "In Review" and "Done" for work that is approved but not live. The summary counts it as open. Only in that column a task carries `deployNote` (one line, why it is not live yet); `updateTask` refuses the note elsewhere, and `updateTask` and `moveTask` clear it when the task leaves the column. `move` also accepts the note, so that Undo brings a card back together with its reason.
- **Review checks**: a task in "In Review" carries three checks, `reviewKinds` = human, opus, fable, stored as `tasks.reviews_passed` (the reviews that passed; the rest are owed, see `reviewsOwed` in `src/lib/reviews.ts`). `updateTask` and `moveTask` take `reviews` with only the reviews that change, refuse it outside that column, clear the checks when the task moves to a column before "In Review", and keep them when it moves on. Moving on is not blocked by an owed review. The `reviewOwed` filter (board, All Tasks, assistant, MCP `list_tasks`) matches only tasks in "In Review". Who sets a review is fixed by the channel (`reviewsBy` in `updateTask` and `moveTask`, `reviewsSetBy` in `src/lib/reviews.ts`): the REST routes pass `"person"`, which may set only `human` (the Human button on the card and in the open task); MCP `update_task` passes `"agent"`, which may set all three: `opus` and `fable` after that model's review, and `human` only when the person said in the session that they validated the work (the field's description in `agentReviewsSchema` tells the agent so); the assistant sets none. A client sees only the human review: every place that returns a task or the activity log to a caller applies `withVisibleReviews`, `visibleReviewFilter` or `reviewEventsVisibleTo` with the caller's role on that project; the last also hides from a client whether a human review was marked in the app or through an agent. Apply them in any new place that returns tasks.
- **Who created a task**: `tasks.created_via` is `person`, `agent` or empty (a task from before the column). `createTask` takes it as its last argument, fixed by the channel: the REST route and the assistant pass `"person"` (the assistant acts for the person in the chat), MCP `create_task` and `create_tasks` pass `"agent"` (`create_tasks` goes through `createTasks`: up to 20 tasks in one transaction, inserted last first so that the first task ends on top). A sort by priority puts a person's task before an agent's task of the same priority (`creatorRank` in `orderClause`, `compareTasks`); a task of unknown origin sits between them. A client never sees the value: `withVisibleReviews` and `summarizeTask` blank it, and `listTasks` ranks by creator only when its caller passes `personFirst` (from `seesTaskCreator(role)`), so that the order does not give the value away.
- **Repositories**: a project can have several git repositories (table `repositories`: name, normalized `remote`, position; `src/lib/data/repositories.ts`), and a task belongs to at most one of them (`tasks.repository_id`). A repository is only a label and a filter on the project's one board: it has no members, permissions or address of its own, and everyone on the project sees every repository, clients included. Owners and managers edit the list (`canManageRepositories`). A task without a repository is shown under "General"; the filter names such tasks with the sentinel `none` (`NO_REPOSITORY`, as in `?repositoryId=<id>,none`). `normalizeRemote` (`src/lib/git-remote.ts`) turns every spelling of a remote into one `host/path` without credentials, so that an agent on any machine finds its repository by `git remote get-url origin`; a local path is refused. Deleting a repository keeps its tasks.
- **Attachments**: every blob path is built by `attachmentBlobPath` (the browser hook and the MCP tool), and `uploadTokenOptions` signs only one plain segment under `tasks/<taskId>/`. A stored file is read only through `readStoredFile`, which checks the host first; never call `get` from `@vercel/blob` directly. A browser upload goes straight to the store, up to 10 MB; the MCP tool `add_attachment` takes 3 MB, because its file travels as base64 inside one request body.
- **Chat** sends only `{ id, message, agencySlug, projectSlug? }`; the server owns history, accepts only text parts and caps output tokens.
- **Post-login routing**: `src/app/page.tsx` → `resolveLandingPath` (0 agencies → `/agencies`, 1 → that agency, many → last active). `[agencySlug]/layout.tsx` records the last active agency with `after()`.
- **`src/proxy.ts`** redirects anonymous page requests to `/login?next=...` and answers anonymous API requests with 401 JSON. `/api/mcp` is public (it does its own Bearer auth), and so are `/invite/[token]` and `/api/invites/accept` (the link is the credential).
- **Accounts are created only by their owner, through an emailed invite.** Adding a member takes `{ email, role }`: an address with an account joins at once (201); an address without an account gets a row in `invites` (sha256 of a single-use token, 7 days) and a link to `/invite/[token]`, where the person chooses their own name and password (202). Opening one link also uses up every other working invite to the same address, so a person who was invited to several places joins all of them. Nobody sets a password for somebody else. For the same reason the sign-in email cannot be edited (`PATCH /api/auth/me` answers 403 for `email`) until a change is confirmed by a link sent to the new address. While outbound email is not configured (`isMailConfigured()` in `src/lib/mail.ts`), adding an unknown address is refused with 403, so no new account can be created at all. Invite email is rate limited in `inviteByEmail` per sender (20 an hour), per sender and mailbox (3 a day) and per mailbox overall (10 a day); `inviteLimiterKey` counts `name+tag@` spellings as one mailbox; when the limiter store is unreachable, nothing is sent (503). Each members page lists the pending invites of its place (`listPendingInvites`); `DELETE .../members/invites/[inviteId]` cancels one.

## Gotchas
- `buttonVariants` lives in a client module; never call it from a Server Component. Use `<Button render={<Link/>}>`.
- BSD `sed` has no long flags; `grep` on the dev machine is `ugrep` (quote globs).
- `tests/setup.ts` mocks `@/db`, `@/lib/rate-limit`, `@vercel/blob` and the title model. The full Vitest suite takes about 3.5 minutes; run it in the background with output to a log.
- Playwright global setup **drops and reseeds** `DATABASE_URL_TEST` and refuses to run when it is unset, or when any other Postgres address in the environment names the same host and database (`tests/e2e/database-guard.ts`).
- Notifications (Resend, react-email, digest cron) were removed in October 2026; do not reintroduce them without the per-agency design. The only mail that the app sends is the invite, as plain text through Resend's HTTP API with `fetch` (no package).
- `tests/setup.ts` also mocks `@/lib/mail` as "not configured"; a test that needs invites sets `vi.mocked(isMailConfigured).mockReturnValue(true)`. Playwright runs without outbound email, so `tests/e2e/invites.ts` stores an invite straight in the E2E database.
- Env is validated in `src/lib/env.ts`; a build needs placeholder values for every required key.

## Commands
- `just dev` / `bun dev`
- `just ci` = `typecheck`, `lint`, `test`, `build`
- `just test-e2e` (needs `DATABASE_URL_TEST`)
- `just db-generate`, `just db-migrate`, `just db-seed` (seed truncates everything; refuses in production and on a database with real accounts unless `--wipe=<host>` names it)

## Environment Variables
`DATABASE_URL`, `JWT_SECRET`, `ANTHROPIC_API_KEY`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` are required (production gets them as `KV_REST_API_URL` / `KV_REST_API_TOKEN` from the Upstash Marketplace integration, which `readEnv` accepts); `BLOB_READ_WRITE_TOKEN`, `NEXT_PUBLIC_APP_URL`, `DATABASE_URL_TEST` are optional. `RESEND_API_KEY` and `MAIL_FROM` are optional and only work together with `NEXT_PUBLIC_APP_URL`: without all three, invites are off and nobody new can be added. Invite links are built from `NEXT_PUBLIC_APP_URL` only, never from a request's host, which could be forged. An invite stops working when its sender is no longer an owner of the agency (or a manager of the project).

## Commits
This repository is built with AI coding agents, and its history says so. Every commit has a gitmoji subject, a short body that explains what changed and why, and a `Co-Authored-By:` trailer that names the model that wrote it. This overrides any personal rule about subject-only commits.

An agent may push `main` on its own judgment, without asking first (the owner's rule of 2026-12-31). A push deploys, so push only work that passes `typecheck`, `lint` and the tests, and say in the same message which gate (the owner's validation, a code review) is still open.

## Docs
- Design: `docs/superpowers/specs/2026-04-11-multi-tenant-design.md`
- Production migration: `docs/runbooks/2026-10-multi-tenant-migration.md`
