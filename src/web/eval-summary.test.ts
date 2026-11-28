import { describe, it, expect } from "vitest";
import { summarize, worstCases, type CaseResult, type Scores } from "./eval-summary";

const s = (n: number): Scores => ({ accuracy: n, fluency: n, voice: n, glossary: n });
const r = (over: Partial<CaseResult> & { caseId: string }): CaseResult => ({ violations: 0, ...over });

describe("summarize", () => {
  it("handles no results", () => {
    const x = summarize([]);
    expect(x.n).toBe(0);
    expect(x.rated).toBe(0);
    expect(x.okRate).toBeUndefined();
    expect(x.candidate).toBeUndefined();
    expect(x.avgLatencyS).toBeUndefined();
  });

  it("counts cases and the share with no rule violations", () => {
    const x = summarize([r({ caseId: "a" }), r({ caseId: "b", violations: 2 }), r({ caseId: "c" }), r({ caseId: "d", violations: 1 })]);
    expect(x.n).toBe(4);
    expect(x.cleanRate).toBe(0.5);
    expect(x.avgViolations).toBe(0.75);
  });

  it("computes the human pass rate over rated cases only", () => {
    const x = summarize([
      r({ caseId: "a", rating: "ok" }),
      r({ caseId: "b", rating: "ok" }),
      r({ caseId: "c", rating: "meh" }),
      r({ caseId: "d", rating: "bad" }),
      r({ caseId: "e" }), // not rated
    ]);
    expect(x.rated).toBe(4);
    expect(x.okRate).toBe(0.5);
    expect(x.okOrMehRate).toBe(0.75);
  });

  it("averages latency over the cases that have one", () => {
    const x = summarize([r({ caseId: "a", latencyS: 2 }), r({ caseId: "b", latencyS: 4 }), r({ caseId: "c" })]);
    expect(x.avgLatencyS).toBe(3);
  });

  it("averages judge scores for candidate and baseline and reports the gap", () => {
    const x = summarize([
      r({ caseId: "a", candidate: s(3), baseline: s(5) }),
      r({ caseId: "b", candidate: s(4), baseline: s(4) }),
      r({ caseId: "c" }), // never judged: excluded from the score averages
    ]);
    expect(x.candidate).toEqual(s(3.5));
    expect(x.baseline).toEqual(s(4.5));
    expect(x.gap).toEqual(s(-1));
  });
});

describe("worstCases", () => {
  it("lists the cases where the candidate trails the baseline most", () => {
    const out = worstCases(
      [
        r({ caseId: "small-gap", candidate: s(4), baseline: s(5) }),
        r({ caseId: "big-gap", candidate: s(2), baseline: s(5) }),
        r({ caseId: "no-gap", candidate: s(5), baseline: s(5) }),
        r({ caseId: "unjudged" }),
      ],
      2,
    );
    expect(out).toEqual(["big-gap", "small-gap"]);
  });

  it("breaks ties with the number of rule violations", () => {
    const out = worstCases(
      [
        r({ caseId: "fewer", candidate: s(3), baseline: s(5), violations: 0 }),
        r({ caseId: "more", candidate: s(3), baseline: s(5), violations: 3 }),
      ],
      2,
    );
    expect(out).toEqual(["more", "fewer"]);
  });

  it("falls back to violations for cases without judge scores", () => {
    const out = worstCases([r({ caseId: "clean" }), r({ caseId: "dirty", violations: 2 })], 5);
    expect(out).toEqual(["dirty"]);
  });
});
