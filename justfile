set dotenv-filename := ".env.local"

# Start dev server
dev:
    bun dev

# Production build
build:
    bun run build

# Run ESLint
lint:
    bun run lint

# Type-check without emitting
typecheck:
    bun run typecheck

# Run unit and integration tests
test:
    bun run test

# Run tests in watch mode
test-watch:
    bun run test:watch

# Run Playwright end-to-end tests
test-e2e:
    bun run test:e2e

# Everything CI runs, in order
ci: typecheck lint test build

# Generate migrations from schema changes
db-generate:
    bunx drizzle-kit generate

# Apply pending migrations
db-migrate:
    bunx drizzle-kit migrate

# Seed database with sample data
db-seed:
    bun run src/db/seed.ts

# Open Drizzle Studio (DB browser)
db-studio:
    bunx drizzle-kit studio
