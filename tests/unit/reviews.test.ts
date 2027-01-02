import { describe, expect, it } from "vitest";
import { eventsAsSeenBy, filtersAsSeenBy, reviewsOwed, reviewsSetBy, withHumanReview, reviewsVisibleTo, taskAsSeenBy } from "@/lib/reviews";
import { EMPTY_FILTERS } from "@/lib/task-filters";

describe("reviewsOwed", () => {
  it("lists the reviews that a task in review has not passed, in the order human, Opus, Fable", () => {
    expect(reviewsOwed({ status: "in_review", reviewsPassed: [] })).toEqual(["human", "opus", "fable"]);
    expect(reviewsOwed({ status: "in_review", reviewsPassed: ["opus"] })).toEqual(["human", "fable"]);
    expect(reviewsOwed({ status: "in_review", reviewsPassed: ["fable", "human", "opus"] })).toEqual([]);
  });

  it("owes nothing outside review", () => {
    expect(reviewsOwed({ status: "in_progress", reviewsPassed: [] })).toEqual([]);
    expect(reviewsOwed({ status: "to_deploy", reviewsPassed: ["human"] })).toEqual([]);
  });
});

describe("reviewsSetBy", () => {
  it("gives a person the human review only, and an agent all three", () => {
    expect(reviewsSetBy("person")).toEqual(["human"]);
    expect(reviewsSetBy("agent")).toEqual(["human", "opus", "fable"]);
    expect(reviewsSetBy(undefined)).toEqual([]);
  });
});

describe("reviewsVisibleTo", () => {
  it("shows a client only the human review", () => {
    expect(reviewsVisibleTo("client")).toEqual(["human"]);
    expect(reviewsVisibleTo(null)).toEqual(["human"]);
    for (const role of ["owner", "manager", "member", "contributor"] as const) {
      expect(reviewsVisibleTo(role)).toEqual(["human", "opus", "fable"]);
    }
  });
});

describe("taskAsSeenBy", () => {
  it("drops the model reviews from a task that a client reads", () => {
    const task = { id: "t", status: "in_review" as const, reviewsPassed: ["human", "fable"] as const };
    expect(taskAsSeenBy("client", task)).toEqual({ id: "t", status: "in_review", reviewsPassed: ["human"] });
    expect(taskAsSeenBy("member", task)).toBe(task);
  });

  it("blanks the creator and the session of a task that a client reads", () => {
    const task = { reviewsPassed: [], createdVia: "agent" as const, sessionId: "s", sessionSince: new Date(0) };
    expect(taskAsSeenBy("client", task)).toEqual({ reviewsPassed: [], createdVia: null, sessionId: null, sessionSince: null });
    expect(taskAsSeenBy(null, task)).toEqual({ reviewsPassed: [], createdVia: null, sessionId: null, sessionSince: null });
    expect(taskAsSeenBy("contributor", task)).toBe(task);
  });
});

describe("filtersAsSeenBy", () => {
  const filters = (named: object) => ({ ...EMPTY_FILTERS, status: ["todo" as const], ...named });

  it("finds nothing for a client who names a session, and every task for a client who asks for tasks without a session", () => {
    expect(filtersAsSeenBy("client", filters({ sessionId: ["s"] }))).toBeNull();
    expect(filtersAsSeenBy("client", filters({ sessionId: ["s", "none"] }))).toEqual(filters({ sessionId: undefined }));
    expect(filtersAsSeenBy("member", filters({ sessionId: ["s"] }))).toEqual(filters({ sessionId: ["s"] }));
  });

  it("finds nothing for a client who names only reviews that a client cannot see", () => {
    expect(filtersAsSeenBy("client", filters({ reviewOwed: ["opus"] }))).toBeNull();
    expect(filtersAsSeenBy("client", filters({ reviewOwed: ["human", "opus"] }))).toEqual(filters({ reviewOwed: ["human"] }));
    expect(filtersAsSeenBy("client", filters({}))).toEqual(filters({}));
  });
});

describe("eventsAsSeenBy", () => {
  it("leaves a change of the session out for a client", () => {
    const events = ["title_changed", "session_changed"].map((type) => ({ type, newValue: null, metadata: null }));
    expect(eventsAsSeenBy("client", events).map((event) => event.type)).toEqual(["title_changed"]);
    expect(eventsAsSeenBy("member", events)).toEqual(events);
  });
});

describe("withHumanReview", () => {
  it("changes the human review of a task and nothing else", () => {
    const task = { id: "t", status: "to_deploy" as const, position: 500, reviewsPassed: ["opus"] as const };
    expect(withHumanReview(task, true)).toEqual({ ...task, reviewsPassed: ["human", "opus"] });
    expect(withHumanReview({ ...task, reviewsPassed: ["human", "opus"] as const }, true).reviewsPassed).toEqual(["human", "opus"]);
    expect(withHumanReview({ ...task, reviewsPassed: ["human", "fable"] as const }, false)).toEqual({ ...task, reviewsPassed: ["fable"] });
  });
});
