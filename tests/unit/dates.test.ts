import { describe, expect, it } from "vitest";
import { formatDueDate, formatRelativeTime, isOverdue, segmentsToIso } from "@/lib/dates";

const today = new Date("2026-10-24T15:00:00Z");

describe("formatDueDate", () => {
  it("describes the due day relative to today in whole days", () => {
    expect(formatDueDate("2026-10-24", today)).toBe("Today");
    expect(formatDueDate("2026-10-25", today)).toBe("Tomorrow");
    expect(formatDueDate("2026-10-29", today)).toBe("5d");
    expect(formatDueDate("2026-10-21", today)).toBe("3d overdue");
  });

  it("is null without a date", () => {
    expect(formatDueDate(null, today)).toBeNull();
  });
});

describe("isOverdue", () => {
  it("is true only for a past due date on an unfinished task", () => {
    expect(isOverdue("2026-10-23", "todo", today)).toBe(true);
    expect(isOverdue("2026-10-24", "todo", today)).toBe(false);
    expect(isOverdue("2026-10-23", "done", today)).toBe(false);
    expect(isOverdue(null, "todo", today)).toBe(false);
  });
});

describe("formatRelativeTime", () => {
  it("counts minutes, hours and days back from now", () => {
    expect(formatRelativeTime("2026-10-24T14:59:40Z", today)).toBe("just now");
    expect(formatRelativeTime("2026-10-24T14:20:00Z", today)).toBe("40m ago");
    expect(formatRelativeTime("2026-10-24T10:00:00Z", today)).toBe("5h ago");
    expect(formatRelativeTime("2026-10-21T10:00:00Z", today)).toBe("3d ago");
  });

  it("falls back to a calendar date after a week", () => {
    expect(formatRelativeTime("2026-09-01T10:00:00Z", today)).toBe("Sep 1");
  });
});

describe("segmentsToIso", () => {
  it("waits for two digits in month and day while the person is still typing", () => {
    expect(segmentsToIso({ year: "2026", month: "12", day: "1" }, "typing")).toBeNull();
    expect(segmentsToIso({ year: "2026", month: "1", day: "15" }, "typing")).toBeNull();
    expect(segmentsToIso({ year: "2026", month: "12", day: "15" }, "typing")).toBe("2026-12-15");
  });

  it("accepts single digits once the person has left the field", () => {
    expect(segmentsToIso({ year: "2026", month: "3", day: "7" }, "done")).toBe("2026-03-07");
  });

  it("rejects dates that do not exist and incomplete years", () => {
    expect(segmentsToIso({ year: "2026", month: "02", day: "30" }, "done")).toBeNull();
    expect(segmentsToIso({ year: "202", month: "02", day: "03" }, "done")).toBeNull();
    expect(segmentsToIso({ year: "2026", month: "", day: "03" }, "done")).toBeNull();
  });
});
