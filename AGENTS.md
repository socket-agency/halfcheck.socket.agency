# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.

Project conventions, architecture and gotchas live in `CLAUDE.md`. Every behavior change ships with a test: pure logic in `tests/unit`, data layer and routes in `tests/integration` (PGlite, no services needed), user flows in `tests/e2e` (Playwright, needs `DATABASE_URL_TEST`).
