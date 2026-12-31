import { describe, expect, it } from "vitest";
import { reviewsOwed } from "@/lib/reviews";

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
