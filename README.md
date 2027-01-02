# Halfcheck

**Open-source kanban boards for agencies, with a built-in AI assistant.** One account can belong to several agencies; each agency runs any number of project boards; each board has its own staff and clients. The assistant answers questions and does the busywork (creating tasks, summarising progress, drafting reports) inside whatever project you are looking at.

Built for small agencies and freelancers who want a plain, opinionated board with clear boundaries between their team and their clients.

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/socket-agency/halfcheck.socket.agency&env=DATABASE_URL,JWT_SECRET,ANTHROPIC_API_KEY,UPSTASH_REDIS_REST_URL,UPSTASH_REDIS_REST_TOKEN,BLOB_READ_WRITE_TOKEN)

![Board](docs/screenshots/screenshot.png)

<details>
<summary>Task detail & AI chat</summary>

![Task detail](docs/screenshots/task-detail.png)

![AI chat](docs/screenshots/ai-chat.png)

</details>

---

## Features

- **Agencies and projects** — every board lives at `/<agency>/<project>`; people join an agency as staff or a single project as a client, contributor or manager
- **Kanban board** — drag-and-drop across Backlog, To Do, In Progress, In Review, To Deploy and Done; moves are sent by identity, so filtered boards never scramble hidden cards
- **Filters that live in the URL** — search, status, priority, assignee, team and overdue filters survive reloads and can be shared as links
- **Agency dashboard** — open work, completion, overdue and stale tasks with a per-project breakdown, plus an agency-wide task list you can sort and filter
- **AI assistant** — scoped to the agency and the project on screen; tools match the role of whoever is asking
- **MCP server** — connect Claude Code, Codex or any MCP client with an agency API key; the key inherits the memberships of the person who made it
- **Comments, attachments and an activity log** on every task
- **Owner-managed accounts** — there is no public sign-up; an owner adds people by email and can create an account on the spot

### Who can do what

Roles are per membership. Agency **owners** and **members** are staff and see every project; **managers**, **contributors** and **clients** are attached to single projects.

| | Owner | Member | Manager | Contributor | Client |
|---|:---:|:---:|:---:|:---:|:---:|
| See every project in the agency | ✓ | ✓ | — | — | — |
| Dashboard and agency task list | ✓ | ✓ | own projects | — | — |
| Create projects, manage agency members and settings | ✓ | — | — | — | — |
| Manage a project's members and settings | ✓ | — | ✓ | — | — |
| Create tasks | any column | any column | any column | any column | backlog only |
| Move tasks between columns | ✓ | ✓ | ✓ | ✓ | — |
| Edit tasks | ✓ | ✓ | ✓ | ✓ | own backlog tasks |
| Delete tasks | ✓ | ✓ | ✓ | — | — |
| Comments and attachments | ✓ | ✓ | ✓ | ✓ | ✓ |
| AI: change tasks | ✓ | ✓ | ✓ | ✓ | backlog creation only |
| API keys | ✓ | ✓ | ✓ | ✓ | if the agency allows it |

---

## Tech Stack

| Layer | Tech |
|-------|------|
| Framework | [Next.js 16](https://nextjs.org/) (App Router, React 19) |
| UI | [shadcn/ui](https://ui.shadcn.com/) on [Base UI](https://base-ui.com/) + [Tailwind CSS v4](https://tailwindcss.com/) |
| Database | PostgreSQL ([Neon](https://neon.tech/)) + [Drizzle ORM](https://orm.drizzle.team/) |
| Auth | Password-based, Argon2id hashing, JWT session cookies, rate limiting via [Upstash Redis](https://upstash.com/) |
| Drag & drop | [@dnd-kit](https://dndkit.com/) |
| AI | [Vercel AI SDK](https://sdk.vercel.ai/) + [Anthropic](https://www.anthropic.com/) (tool use) |
| MCP | [Model Context Protocol](https://modelcontextprotocol.io/) server over Streamable HTTP |
| File storage | [Vercel Blob](https://vercel.com/docs/storage/vercel-blob) |
| Tests | [Vitest](https://vitest.dev/) with in-process [PGlite](https://pglite.dev/) migrations, [Playwright](https://playwright.dev/) against a Neon branch |
| Runtime | [Bun](https://bun.sh/) |

---

## Getting Started

### Prerequisites

- [Bun](https://bun.sh/) (v1.0+)
- [just](https://github.com/casey/just) (`brew install just`) — optional but recommended
- A PostgreSQL database ([Neon](https://neon.tech/) free tier works)
- An [Upstash Redis](https://upstash.com/) database (free tier) for rate limiting
- An [Anthropic](https://console.anthropic.com/) API key

### 1. Clone and install

```bash
git clone https://github.com/socket-agency/halfcheck.socket.agency.git
cd halfcheck.socket.agency
bun install
```

### 2. Configure environment

```bash
cp .env.example .env.local
```

| Variable | Required | Description |
|----------|:--------:|-------------|
| `DATABASE_URL` | ✓ | PostgreSQL connection string |
| `JWT_SECRET` | ✓ | Secret for signing session tokens (at least 16 characters, use 32+) |
| `ANTHROPIC_API_KEY` | ✓ | Anthropic API key for the assistant |
| `UPSTASH_REDIS_REST_URL` | ✓ | Upstash REST URL for rate limiting (`KV_REST_API_URL` from the Vercel Marketplace integration also works) |
| `UPSTASH_REDIS_REST_TOKEN` | ✓ | Upstash REST token (or `KV_REST_API_TOKEN`) |
| `BLOB_READ_WRITE_TOKEN` | | Vercel Blob token (file attachments) |
| `NEXT_PUBLIC_APP_URL` | | Public URL of the app |
| `DATABASE_URL_TEST` | | A separate Neon branch for Playwright; global setup wipes and reseeds it |

### 3. Run migrations

```bash
bunx drizzle-kit migrate
```

### 4. Seed the database (optional)

Creates two agencies, three projects and sample tasks. The seed truncates every table first. It refuses to run with `NODE_ENV=production`, and it refuses a database that holds accounts other than the seeded ones unless you pass `--wipe=<database host>`.

```bash
bun run src/db/seed.ts
```

Accounts after seeding:

| Role | Email | Password | Access |
|------|-------|----------|--------|
| Owner | `admin@socket.agency` | `admin123` | Owner of Acme Agency and Pixel Studio |
| Member | `jane@socket.agency` | `member123` | Acme staff, contributor on Website Redesign |
| Client | `alice@example.com` | `client123` | Website Redesign and Brand Identity |
| Client | `bob@example.com` | `client123` | Mobile App |

### 5. Start the dev server

```bash
bun dev
```

Open [http://localhost:3000](http://localhost:3000). After login you land on your agency (`/acme`), or on `/agencies` if you belong to several and have not picked one yet.

---

## Commands

With [just](https://github.com/casey/just) (auto-loads `.env.local`):

| Command | Description |
|---------|-------------|
| `just dev` | Start dev server |
| `just build` | Production build |
| `just lint` | Run ESLint |
| `just typecheck` | Type-check without emitting |
| `just test` | Unit and integration tests (Vitest, in-process PGlite) |
| `just test-watch` | Vitest in watch mode |
| `just test-e2e` | Playwright end-to-end tests (needs `DATABASE_URL_TEST`) |
| `just ci` | typecheck, lint, test, build in that order |
| `just db-generate` | Generate migrations from schema changes |
| `just db-migrate` | Apply pending migrations |
| `just db-seed` | Seed database with sample data |
| `just db-studio` | Open Drizzle Studio (DB browser) |

<details>
<summary>Without <code>just</code></summary>

You'll need to load `.env.local` yourself for DB commands.

| Command | Description |
|---------|-------------|
| `bun dev` | Start dev server |
| `bun run build` | Production build |
| `bun run lint` | Run ESLint |
| `bun run typecheck` | Type-check |
| `bun run test` | Vitest |
| `bun run test:e2e` | Playwright |
| `bunx drizzle-kit generate` | Generate migrations from schema changes |
| `bunx drizzle-kit migrate` | Apply pending migrations |
| `bun run src/db/seed.ts` | Seed database with sample data |
| `bunx drizzle-kit studio` | Open Drizzle Studio (DB browser) |

</details>

### Tests

- `tests/unit/` covers pure modules (permissions, filters, slugs, board moves).
- `tests/integration/` runs the data layer, API routes, chat and MCP against a fresh PGlite database per file, with every migration applied in order. No external services are needed; blob storage, rate limiting and the title model are mocked in `tests/setup.ts`.
- `tests/e2e/` drives the built app in Chromium as owner, member and client. Global setup drops, migrates and seeds `DATABASE_URL_TEST`, so point it at a throwaway Neon branch, never at your real database. Specs tagged `@external` call the real Anthropic API; skip them with `bunx playwright test --grep-invert @external`.

---

## Project Structure

```
src/
├── app/
│   ├── page.tsx                       # Sends a signed-in user to their agency
│   ├── (auth)/login/                  # Public login page (honours ?next=)
│   ├── (global)/                      # Pages outside any agency
│   │   ├── agencies/                  # Agency picker and creation
│   │   ├── account/                   # Profile and password
│   │   └── tasks/[id]/                # Legacy deep links, redirected into the project
│   ├── (workspace)/[agencySlug]/      # Everything inside one agency
│   │   ├── page.tsx                   # Dashboard (staff) or redirect to the first project
│   │   ├── all-tasks/ members/ api-keys/ settings/
│   │   ├── _components/               # Sidebar, agency switcher, dashboard pieces, assistant sheet
│   │   └── [projectSlug]/             # Board, task dialog, project members and settings
│   └── api/
│       ├── auth/                      # login, logout, me, change-password
│       ├── agencies/                  # List and create agencies
│       ├── [agencySlug]/              # Agency, projects, members, all-tasks, api-keys, conversations
│       ├── [agencySlug]/[projectSlug]/tasks/   # Task CRUD, move, comments, events, attachments
│       ├── chat/                      # Assistant streaming endpoint
│       └── mcp/                       # MCP server endpoint
├── components/                        # Shared UI (shadcn/ui under ui/)
├── db/
│   ├── schema.ts                      # Drizzle schema
│   ├── fixtures.ts                    # Seed data shared by the seed script and tests
│   └── seed.ts                        # Seed CLI
├── hooks/                             # Client data hooks
├── proxy.ts                           # Auth gate: redirects pages, returns 401 JSON for APIs
└── lib/
    ├── data/                          # Tenant-scoped data access, one module per table group
    ├── schemas/                       # zod schemas shared by REST, the assistant and MCP
    ├── ai/                            # Assistant context, tools and prompts
    ├── mcp/                           # MCP server and per-request context
    ├── auth.ts api-auth.ts            # Sessions and route guards
    ├── permissions.ts                 # The role matrix above, as pure functions
    └── workspace.ts                   # Server-side workspace loading for pages
```

---

## MCP Integration

The app exposes a [Model Context Protocol](https://modelcontextprotocol.io/) server so external AI tools can work on your boards.

### Setup

1. Open **API keys** in the agency sidebar and create a key. It is shown once.
2. Add the server to your client config:

```json
{
  "mcpServers": {
    "halfcheck": {
      "type": "streamable-http",
      "url": "https://your-domain.com/api/mcp",
      "headers": {
        "Authorization": "Bearer sk_live_..."
      }
    }
  }
}
```

A key acts as the person who created it, with their current memberships; it stops working when they leave the agency. Clients can only create keys if the agency's settings allow it.

### Available tools

| Tool | Description |
|------|-------------|
| `list_projects` | Projects you can see, with your role on each |
| `list_tasks` | Tasks across your projects, filterable by project, status, priority, team, assignee, repository, feature, session (not for clients), overdue, an owed review or text; each task says whether a person or an agent created it (`createdVia`) |
| `list_repositories` | Git repositories of your projects, with the remote that tells an agent which repository it is working in |
| `create_repository` | Add a repository to a project, with its name and git remote (owners and managers) |
| `list_features` | Features of your projects, the named groups of tasks across repositories, and which of them are finished |
| `create_feature` | Add a feature to a project (owners and managers) |
| `get_task` | Full task details with comment and attachment counts |
| `create_task` | Create a task, optionally in a repository, a feature and a session of the project (clients: backlog only, no session) |
| `create_tasks` | Create up to 20 tasks in one project in one call: all of them or none, in the order given, optionally all in one session (not for clients) |
| `update_task` | Update task fields within your role, the session that works on the task included (not for clients) |
| `delete_task` | Delete a task (staff and managers) |
| `get_task_comments` / `add_comment` | Read and write comments |
| `get_task_attachments` / `add_attachment` / `get_attachment_file` | Attachment metadata, uploads and inline images |
| `start_session` | Record the Claude Code session that works on a project: its name, Claude Code id, directory, host and repository; the same Claude Code id opens the old record again (not for clients) |
| `end_session` | Mark a session as ended (not for clients) |
| `list_sessions` | Sessions of a project with what is needed to resume them, open sessions first (not for clients) |
| `get_session_messages` | Comments by people on the tasks of a session that the session has not read yet, each with its author and the author's role; comments by clients are left out; marks them as read unless `peek` is set, which only the person who started the session, an owner or a manager can do (not for clients) |
| `mark_session_read` | Mark the comments of a session as read up to `throughSeq`, for a caller that peeked and delivered them (not for clients) |
| `list_members` | People on a project, with the ids used for assignment |
| `get_board_summary` | Progress, overdue and stale-task stats for a project or the whole agency |

### Comments in a Claude Code session

Two small programs in `agent/claude-code` bring the comments that your team writes on a task into the Claude Code session that works on it. [Their README](agent/claude-code/README.md) says how to install them and what their limits are.

---

## Deployment

### Vercel

A standard Next.js app; Vercel detects everything automatically.

1. Import the repo in the Vercel dashboard
2. Add the environment variables from `.env.example`
3. Deploy

Run migrations against your production database before promoting a build that needs them:

```bash
DATABASE_URL="your-prod-url" bunx drizzle-kit migrate
```

Moving an existing single-board install onto this version is a one-way schema change; follow [docs/runbooks/2026-10-multi-tenant-migration.md](docs/runbooks/2026-10-multi-tenant-migration.md).

### Self-hosting (VPS / Docker / bare metal)

The app runs anywhere Node or Bun runs.

**1. Build the standalone output:**

```bash
bun install
bun run build
```

Next.js produces a `.next/standalone` directory with everything needed to run the server. Copy `.next/static` into `.next/standalone/.next/static` and `public` into `.next/standalone/public`:

```bash
cp -r .next/static .next/standalone/.next/static
cp -r public .next/standalone/public
```

> **Note:** You need to enable standalone output first. Add `output: "standalone"` to `next.config.ts`.

**2. Run the server:**

```bash
DATABASE_URL="postgres://..." \
JWT_SECRET="your-secret" \
ANTHROPIC_API_KEY="sk-ant-..." \
UPSTASH_REDIS_REST_URL="https://..." \
UPSTASH_REDIS_REST_TOKEN="..." \
node .next/standalone/server.js
```

The server starts on port 3000 by default. Set `PORT` to change it.

**3. Database:**

Any PostgreSQL instance works. Run migrations before starting the server:

```bash
DATABASE_URL="your-prod-url" bunx drizzle-kit migrate
```

**4. File storage:**

Attachments use Vercel Blob, which also works outside Vercel hosting. To use another store, swap the upload and download code in `src/lib/data/attachments.ts` and the attachment routes.

**5. Reverse proxy:**

Put the app behind nginx, Caddy, or similar for SSL termination:

```nginx
server {
    server_name plan.example.com;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

Use a process manager like `pm2` or `systemd` to keep the server running.

---

## Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/your-feature`)
3. Make your changes with tests
4. Run `just ci`
5. Commit with a descriptive message
6. Open a pull request

Please open an issue first for large changes to discuss the approach.

---

## Roadmap

Next up: email invites, saved views, a cross-agency "My tasks" page and per-agency AI keys.

---

## License

[MIT](LICENSE) — use it, fork it, ship it.
