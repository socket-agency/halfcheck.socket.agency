# TODO

## Next plans (in order)
- [ ] Email invites with pending-invite tokens and a `/register` page for invited people
- [ ] Saved views UI (the `saved_views` table already exists)
- [ ] "My tasks" page across every agency and project
- [ ] Per-agency Anthropic key (`agencies.anthropic_api_key` exists; encrypt at rest, feed `getModel({ apiKey })`)
- [ ] Notifications, redesigned per agency (paused; see below)
- [ ] Approval step for AI edits made on client-authored text (`needsApproval` + an approval UI)
- [ ] React component tests (happy-dom + Testing Library)

## Auth & Security
- [ ] Magic links or OAuth providers
- [ ] Password reset flow
- [x] Rate limiting on login and API routes
- [x] Session revocation (`token_version`; logout signs out every device)
- [x] Authorization audit of every API route (tenant-scoped data layer, role matrix in `src/lib/permissions.ts`)
- [x] Strict attachment validation (blob host allowlist, per-task path prefix, content-type allowlist, safe download headers)

## Multi-tenancy & Projects
- [x] Agencies and projects; tasks belong to a project
- [x] Project-level permissions (clients see only their projects)
- [x] Per-person assignment with agency/client team labels
- [ ] Archive view for archived projects

## Task Features
- [ ] Labels/tags system
- [ ] Subtasks and checklists
- [x] File attachments (Vercel Blob)
- [x] Comments on tasks
- [x] Task activity log
- [ ] Task difficulty/points field
- [ ] Estimated hours and time tracking
- [ ] Recurring tasks and templates

## Views & UI
- [x] Filters in the URL (shareable, survive reloads)
- [x] Agency dashboard with per-project breakdown
- [x] Agency-wide sortable task list
- [ ] Calendar and timeline views
- [ ] Bulk actions
- [ ] Keyboard shortcuts
- [ ] Light theme
- [ ] Owner-defined columns

## AI Chat
- [x] Chat history per agency, server-owned (the browser sends only the newest message)
- [x] Role-gated tools for the assistant and MCP, sharing one set of zod schemas with REST
- [ ] Conversation context beyond current tasks (recent activity, documents)
- [ ] Scheduled AI status reports

## Notifications (paused)
Email notifications, the daily digest cron and notification preferences were removed in October 2026 while the app moved to agencies and projects. They come back as a per-agency design.
- [ ] In-app notifications
- [ ] Email notifications per agency
- [ ] Webhooks (Slack, Discord)

## Performance & Infrastructure
- [x] Transactions via the Neon serverless pool
- [x] Optimistic drag-and-drop with rollback
- [x] Indexes on tenant and membership columns
- [ ] Error monitoring (Sentry)
- [ ] Automated backups

## DevOps & Quality
- [x] CI (GitHub Actions: typecheck, lint, Vitest, build, Playwright)
- [x] Vitest for the data layer, API routes, chat and MCP against in-process PGlite
- [x] Playwright end-to-end suite per role
- [x] Production migration runbook (`docs/runbooks/`)
- [x] Environment variable validation (zod)
- [ ] Staging environment

## Integrations
- [ ] Zapier / Make webhooks
- [ ] GitHub integration (link PRs to tasks)
- [ ] Email-to-task creation
- [ ] Calendar sync
