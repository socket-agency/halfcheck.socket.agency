import { describe, expect, it } from "vitest";
import { disposableTestDatabaseUrl } from "../e2e/database-guard";

const LIVE = "postgresql://app:secret@ep-live-1234-pooler.c-3.eu-central-1.aws.neon.tech/neondb?sslmode=require";
const TEST = "postgresql://app:other@ep-test-5678.c-3.eu-central-1.aws.neon.tech/neondb?sslmode=require";

describe("disposableTestDatabaseUrl", () => {
  it("accepts a test database on another host than every other database in the environment", () => {
    expect(disposableTestDatabaseUrl({ DATABASE_URL_TEST: TEST, DATABASE_URL: LIVE, JWT_SECRET: "x" })).toBe(TEST);
  });

  it("accepts another database on the same host", () => {
    const sibling = LIVE.replace("/neondb", "/e2e");
    expect(disposableTestDatabaseUrl({ DATABASE_URL_TEST: sibling, DATABASE_URL: LIVE })).toBe(sibling);
  });

  it("refuses when the test database is not set", () => {
    expect(() => disposableTestDatabaseUrl({ DATABASE_URL: LIVE })).toThrow("DATABASE_URL_TEST is not set");
  });

  it("refuses the same database under another spelling, and names the variable that it matches", () => {
    const unpooled = LIVE.replace("-pooler", "").replace("app:secret", "owner:third").replace("?sslmode=require", "");
    expect(() => disposableTestDatabaseUrl({ DATABASE_URL_TEST: unpooled, DATABASE_URL: LIVE })).toThrow("DATABASE_URL");
    expect(() =>
      disposableTestDatabaseUrl({ DATABASE_URL_TEST: LIVE, DATABASE_URL: TEST, DATABASE_URL_UNPOOLED: unpooled }),
    ).toThrow("DATABASE_URL_UNPOOLED");
    expect(() =>
      disposableTestDatabaseUrl({ DATABASE_URL_TEST: LIVE.replace("postgresql://", "postgres://"), DATABASE_URL: LIVE }),
    ).toThrow("refusing to wipe");
  });

  it("never puts a connection string into its error", () => {
    expect(() => disposableTestDatabaseUrl({ DATABASE_URL_TEST: LIVE, DATABASE_URL: LIVE })).toThrow(
      expect.objectContaining({ message: expect.not.stringContaining("secret") }),
    );
  });

  it("refuses a test database address that is not a Postgres URL", () => {
    expect(() => disposableTestDatabaseUrl({ DATABASE_URL_TEST: "not a url", DATABASE_URL: LIVE })).toThrow(
      "DATABASE_URL_TEST is not a Postgres URL",
    );
  });
});
