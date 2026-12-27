# Runbook: moving production to agencies and projects

Applies the multi-tenant schema (migrations `0012_multi_tenant`, `0013_drop_single_tenant_columns`, `0014_append_order`, `0015_lowercase_emails`) to the live database and ships the matching app build. The schema change is one-way: `0013` drops `users.role`, `users.notification_prefs`, `users.last_digest_sent_at`, `tasks.assignee`, `tasks.reviewer` and `api_keys.role` after `0012` has copied what the new model needs.

Run every command yourself, one at a time, and read its output before the next one. Nothing here is automated on purpose.

## What the migrations do

| Migration | Effect |
|---|---|
| `0012_multi_tenant` | Creates `agencies`, `projects`, `agency_members`, `project_members`, `saved_views` and the new columns. Inserts the agency **Socket Agency** (`socket-agency`) and the project **Default Project** (`default`). Every task, API key and conversation is attached to them. Former owners become agency owners; every non-deleted user becomes a member of the default project (owners as managers, clients as clients). `tasks.team` is copied from the old `assignee`. Old `reviewer` values are archived as system `reviewer_changed` events with `metadata.migration = "0012_multi_tenant"`. Adds the five new CHECK constraints and the lookup indexes. Nothing is dropped. |
| `0013_drop_single_tenant_columns` | Drops the six legacy columns listed above. |
| `0014_append_order` | Adds a `seq` column to `chat_messages`, `comments` and `task_events`, renumbers existing rows by `(created_at, id)` and resets the sequences. |
| `0015_lowercase_emails` | Lowercases and trims every stored email. The new app normalizes emails on sign-in and when adding members, so accounts stored as `Name@Example.com` would otherwise be locked out. Fails if two accounts differ only by case; see the pre-check below. |

After the four run, `drizzle.__drizzle_migrations` holds 16 rows (`0000` through `0015`).

Old links keep working: `/tasks/<id>` redirects to `/socket-agency/default/tasks/<id>`, and `/` sends every signed-in user to `/socket-agency`.

## Before you start

- `main` is green locally: `just ci` passes and the Playwright suite has been run at least once against a Neon branch (`DATABASE_URL_TEST`).
- Vercel has a rate-limit store for Production: either `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`, or the Upstash for Redis Marketplace integration (`vercel integration add upstash/upstash-kv`), whose `KV_REST_API_URL` and `KV_REST_API_TOKEN` the app also reads. `CRON_SECRET`, `RESEND_API_KEY` and `NOTIFICATION_FROM_EMAIL` are no longer read and can be removed.
- `neonctl` is authenticated against the project, and `$DATABASE_URL` in your shell points at production (source `.env.local`).
- Pick a quiet moment. The migration takes seconds, but the app is unusable between "migrate" and "promote".

## 1. Back up

```bash
mkdir -p "$HOME/backups/plan.socket.agency"
pg_dump --format=custom --no-owner --file="$HOME/backups/plan.socket.agency/pre-mt-$(date +%Y%m%d-%H%M).dump" "$DATABASE_URL"
pg_restore --list "$HOME/backups/plan.socket.agency/pre-mt-"*.dump | head
```

Then make a Neon branch as a second restore point and a branch to rehearse on:

```bash
neonctl branches create --parent main --name "pre-mt-snapshot-$(date +%Y%m%d)"
neonctl branches create --parent main --name mt-rehearsal
neonctl connection-string mt-rehearsal
```

## 2. Record the numbers you will check afterwards

Run against production (read-only):

```sql
SELECT count(*) AS tasks, count(*) FILTER (WHERE is_deleted) AS deleted_tasks FROM tasks;
SELECT assignee, count(*) FROM tasks GROUP BY assignee;
SELECT role, count(*) FROM users WHERE is_deleted = false GROUP BY role;
SELECT count(*) AS users_with_reviewer FROM tasks WHERE reviewer IS NOT NULL;
SELECT count(*) AS api_keys FROM api_keys;
SELECT count(*) AS conversations FROM conversations;
SELECT count(*) AS migrations FROM drizzle.__drizzle_migrations;   -- expect 12
-- Must return no rows, or 0015 fails on the unique email constraint. Merge or delete the duplicates first.
SELECT lower(trim(email)) AS email, count(*) FROM users GROUP BY 1 HAVING count(*) > 1;
-- Must return no rows, or 0012 fails on the new unique constraint for attachment addresses. Delete the duplicate rows first.
SELECT url, count(*) FROM attachments GROUP BY url HAVING count(*) > 1;
-- Keys listed here are deleted by 0012, because a key now acts with the access of the account holding it.
-- Tell whoever uses them that they need a new key after the cut-over.
SELECT k.name, k.key_prefix, k.role AS key_role, u.role AS holder_role FROM api_keys k JOIN users u ON u.id = k.user_id WHERE k.role <> u.role;
```

Keep the output; step 5 compares against it.

## 3. Rehearse on the branch

```bash
DATABASE_URL="<mt-rehearsal connection string>" bunx drizzle-kit migrate
```

Expected: four migrations applied, no errors. Then verify on the rehearsal branch:

```sql
SELECT count(*) FROM tasks WHERE project_id IS NULL;                         -- 0
SELECT team, count(*) FROM tasks GROUP BY team;                              -- matches the old assignee distribution
SELECT role, count(*) FROM agency_members GROUP BY role;                     -- owner = number of former owners
SELECT role, count(*) FROM project_members GROUP BY role;                    -- manager = former owners, client = former clients
SELECT count(*) FROM task_events WHERE metadata->>'migration' = '0012_multi_tenant';  -- = users_with_reviewer above
SELECT count(*) FROM api_keys WHERE agency_id IS NULL;                       -- 0
SELECT count(*) FROM conversations WHERE agency_id IS NULL;                  -- 0
SELECT count(*) FROM drizzle.__drizzle_migrations;                           -- 16
SELECT count(*) FROM users WHERE email <> lower(trim(email));                -- 0
SELECT count(*) FROM pg_constraint WHERE contype = 'c' AND connamespace = 'public'::regnamespace AND conname LIKE '%_check';  -- 10
SELECT column_name FROM information_schema.columns WHERE table_name = 'users' AND column_name IN ('role', 'notification_prefs', 'last_digest_sent_at');  -- no rows
SELECT column_name FROM information_schema.columns WHERE table_name = 'tasks' AND column_name IN ('assignee', 'reviewer');  -- no rows
SELECT min(seq), max(seq), count(*) FROM task_events;                        -- min 1, max = count
```

Then run the new build against the rehearsal branch and click around:

```bash
DATABASE_URL="<mt-rehearsal connection string>" bun run build
DATABASE_URL="<mt-rehearsal connection string>" bun run start --port 3100
```

Open http://localhost:3100, log in as the owner, and check: `/` lands on `/socket-agency`, the dashboard shows Default Project, the board at `/socket-agency/default` has every column populated, dragging a card persists after reload, a task's activity shows the archived reviewer entry, a client account sees only the board, and an existing MCP key still answers `tools/list`.

Delete the rehearsal branch when done:

```bash
neonctl branches delete mt-rehearsal
```

## 4. Ship

Build first without taking traffic, then migrate, then promote. Order matters: the old build cannot run on the new schema and the new build cannot run on the old one.

```bash
vercel deploy --prod --skip-domain
```

This deploys the local checkout. Do not push to `main` yet: if the Vercel project is connected to the Git repository, a push would promote the new build onto the old schema.

Note the deployment URL it prints. Then migrate production:

```bash
bunx drizzle-kit migrate
```

Then promote the deployment:

```bash
vercel promote <deployment-url>
```

Only now publish the commits:

```bash
git push origin main
```

## 5. Verify production

Re-run the step 3 queries against `$DATABASE_URL`. Log in as the owner, open `/socket-agency/default`, move a card, open the assistant and ask something, and call MCP once with an existing key.

Then remove the stale environment variables in Vercel (`CRON_SECRET`, `RESEND_API_KEY`, `NOTIFICATION_FROM_EMAIL`) and delete the cron entry if the dashboard still lists one.

## Rollback

Within minutes of promoting, if anything is wrong:

```bash
vercel rollback
```

Then restore the data. Prefer the branch restore, it is instant:

```bash
neonctl branches restore main "pre-mt-snapshot-<date>"
```

Or, from the dump:

```bash
pg_restore --clean --if-exists --no-owner --dbname="$DATABASE_URL" "$HOME/backups/plan.socket.agency/pre-mt-<stamp>.dump"
```

Either way the old build is back on the old schema. Anything written between promote and rollback is lost; say so to whoever was using the app.

## Afterwards

- Rename the agency and project from the settings pages if "Socket Agency / Default Project" is not what you want. Slugs cannot be renamed from the UI yet; `/tasks/<id>` links resolve by task id, so renaming names is safe.
- Keep the `pre-mt-snapshot` branch for a week, then delete it.
