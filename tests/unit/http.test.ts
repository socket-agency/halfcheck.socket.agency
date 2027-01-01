import { describe, expect, it } from "vitest";
import { DrizzleQueryError } from "drizzle-orm/errors";
import { DataError } from "@/lib/data/errors";
import { dataErrorResponse, isUniqueViolation, jsonError, parseJson, pgErrorCode } from "@/lib/http";

describe("jsonError", () => {
  it("builds a JSON response with the status and error message", async () => {
    const response = jsonError(404, "Not found");
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "Not found" });
  });

  it("includes details when given", async () => {
    const response = jsonError(400, "Invalid task data", { fieldErrors: { title: ["Required"] } });
    expect(await response.json()).toEqual({
      error: "Invalid task data",
      details: { fieldErrors: { title: ["Required"] } },
    });
  });
});

describe("parseJson", () => {
  const request = (body: string | null) =>
    new Request("http://localhost/api/x", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
    });

  it("returns the parsed body", async () => {
    const result = await parseJson(request(JSON.stringify({ title: "Hi" })));
    expect(result.data).toEqual({ title: "Hi" });
    expect(result.error).toBeUndefined();
  });

  it("returns a 400 response for malformed JSON", async () => {
    const result = await parseJson(request("{not json"));
    expect(result.data).toBeUndefined();
    expect(result.error?.status).toBe(400);
    expect(await result.error?.json()).toEqual({ error: "Invalid JSON" });
  });

  it("returns a 400 response for an empty body", async () => {
    const result = await parseJson(request(null));
    expect(result.error?.status).toBe(400);
  });
});

describe("pgErrorCode / isUniqueViolation", () => {
  it("reads the SQLSTATE from a raw driver error", () => {
    const err = Object.assign(new Error("duplicate key"), { code: "23505" });
    expect(pgErrorCode(err)).toBe("23505");
    expect(isUniqueViolation(err)).toBe(true);
  });

  it("unwraps drizzle's query error to reach the driver code", () => {
    const cause = Object.assign(new Error("duplicate key"), { code: "23505" });
    const err = new DrizzleQueryError("insert into x", [], cause);
    expect(pgErrorCode(err)).toBe("23505");
    expect(isUniqueViolation(err)).toBe(true);
  });

  it("is false for other errors and non-errors", () => {
    expect(isUniqueViolation(Object.assign(new Error("check"), { code: "23514" }))).toBe(false);
    expect(isUniqueViolation(new Error("plain"))).toBe(false);
    expect(isUniqueViolation(null)).toBe(false);
    expect(pgErrorCode(undefined)).toBeUndefined();
  });
});

describe("dataErrorResponse", () => {
  it("maps each DataError code to its HTTP status with the message", async () => {
    const cases = [
      ["not_found", 404],
      ["conflict", 409],
      ["forbidden", 403],
      ["invalid", 400],
    ] as const;
    for (const [code, status] of cases) {
      const response = dataErrorResponse(new DataError(code, `msg ${code}`));
      expect(response.status).toBe(status);
      expect(await response.json()).toEqual({ error: `msg ${code}` });
    }
  });

  it("names the field that the failure is about", async () => {
    const response = dataErrorResponse(new DataError("conflict", "Taken", "remote"));
    expect(await response.json()).toEqual({ error: "Taken", details: { field: "remote" } });
  });
});
