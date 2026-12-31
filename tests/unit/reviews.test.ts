import { describe, expect, it } from "vitest";
import { reviewsOwed, reviewsSetBy, reviewsVisibleTo, withVisibleReviews } from "@/lib/reviews";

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
  it("gives the human review to a person and the two model reviews to an agent", () => {
    expect(reviewsSetBy("person")).toEqual(["human"]);
    expect(reviewsSetBy("agent")).toEqual(["opus", "fable"]);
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

describe("withVisibleReviews", () => {
  it("drops the model reviews from a task that a client reads", () => {
    const task = { id: "t", status: "in_review" as const, reviewsPassed: ["human", "fable"] as const };
    expect(withVisibleReviews("client", task)).toEqual({ id: "t", status: "in_review", reviewsPassed: ["human"] });
    expect(withVisibleReviews("member", task)).toBe(task);
  });
});
