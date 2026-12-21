import { describe, expect, it } from "vitest";
import { mapLabelled, parseModelReply } from "@/lib/server/answer-mapper";

const qs = ["Q-01", "Q-02", "Q-03"].map((id) => ({ id, category: "c", question: "q", defaultAction: "d" }));
describe("answer mapper", () => {
  it("splits a note on explicit labels", () => {
    const m = mapLabelled("Q-01: Use Cormorant. q-03 - stack in one column. Q-09 ignored", qs);
    expect([...m]).toEqual([["Q-01", "Use Cormorant."], ["Q-03", "stack in one column."]]);
  });
  it("reads the model's JSON, even in a code fence, and drops unknown ids", () => {
    const m = parseModelReply('```json\n{"answers":[{"id":"Q-02","answer":"external portal"},{"id":"Q-77","answer":"x"}]}\n```', qs);
    expect([...m!]).toEqual([["Q-02", "external portal"]]);
  });
  it("returns null for junk so the caller falls back", () => {
    expect(parseModelReply("sorry I cannot", qs)).toBeNull();
    expect(parseModelReply('{"answers":"no"}', qs)).toBeNull();
  });
});
