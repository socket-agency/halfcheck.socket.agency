import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiFetch } from "@/lib/api-client";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("apiFetch", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("parses the JSON body of a successful response", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ tasks: [1, 2] })));

    await expect(apiFetch<{ tasks: number[] }>("/api/x")).resolves.toEqual({ tasks: [1, 2] });
  });

  it("sends `json` as a POST body with the JSON content type and same-origin cookies", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ ok: true }, 201));
    vi.stubGlobal("fetch", fetchMock);

    await apiFetch("/api/x", { json: { title: "Hi" } });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/x");
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("same-origin");
    expect(new Headers(init.headers).get("content-type")).toBe("application/json");
    expect(init.body).toBe(JSON.stringify({ title: "Hi" }));
  });

  it("keeps an explicit method when `json` is given", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ ok: true }));
    vi.stubGlobal("fetch", fetchMock);

    await apiFetch("/api/x", { method: "PATCH", json: { title: "Hi" } });

    expect((fetchMock.mock.calls[0] as [string, RequestInit])[1].method).toBe("PATCH");
  });

  it("resolves to undefined for an empty 204 response", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 204 })));

    await expect(apiFetch("/api/x", { method: "DELETE" })).resolves.toBeUndefined();
  });

  it("throws an ApiError carrying the server's error message and status", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ error: "Slug is taken" }, 409)));

    const failure = apiFetch("/api/x");
    await expect(failure).rejects.toBeInstanceOf(ApiError);
    await expect(failure).rejects.toMatchObject({ status: 409, message: "Slug is taken" });
  });

  it("says which field the server refused, when the server names the field", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ error: "Taken", details: { field: "remote" } }, 409)));
    await expect(apiFetch("/api/x")).rejects.toMatchObject({ message: "Taken", field: "remote" });

    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ error: "Invalid", details: { fieldErrors: {} } }, 400)));
    await expect(apiFetch("/api/x")).rejects.toMatchObject({ message: "Invalid", field: null });
  });

  it("falls back to the status text when the error body is not JSON", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("<html>", { status: 502, statusText: "Bad Gateway" })),
    );

    await expect(apiFetch("/api/x")).rejects.toMatchObject({ status: 502, message: "Bad Gateway" });
  });

  it("wraps a network failure in an ApiError with status 0", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));

    await expect(apiFetch("/api/x")).rejects.toMatchObject({
      status: 0,
      message: "Could not reach the server",
    });
  });
});
