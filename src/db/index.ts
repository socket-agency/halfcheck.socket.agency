import { Pool, neonConfig } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import type { ExtractTablesWithRelations } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT, PgTransaction } from "drizzle-orm/pg-core";
import * as schema from "./schema";
import { env } from "@/lib/env";

// Single statements still travel over HTTP (no socket handshake per request);
// `db.transaction()` opens a pooled WebSocket connection, which needs the
// runtime's global `WebSocket` (Node 22+, Bun, Vercel).
neonConfig.poolQueryViaFetch = true;

const pool = new Pool({ connectionString: env.DATABASE_URL });

export const db = drizzle({ client: pool, schema });

/** Any Drizzle Postgres database over this schema (Neon in the app, PGlite in tests). */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

/** The handle passed to a `db.transaction()` callback. */
export type Tx = PgTransaction<
  PgQueryResultHKT,
  typeof schema,
  ExtractTablesWithRelations<typeof schema>
>;

/** What data-layer functions accept: the database or a transaction within it. */
export type Executor = Db | Tx;
