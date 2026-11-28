import { describe, it, expect } from "vitest";
import { EvalError, EvalService } from "./service";
import { JUDGE_SYSTEM } from "./judge";
import type { EvalCase } from "./cases";
import { BudgetGuard } from "../budget";
import type { LlmClient, LlmRequest } from "../llm";
import type { GameProfile } from "../types";

const profile: GameProfile = {
  title: "Test Game",
  summary: "A test game.",
  rules: ["Keep numbers as digits."],
  glossary: [{ term: "Korok", thai: "โคร็อก" }, { term: "Durability", thai: "ความทนทาน" }],
  characters: [{ name: "Impa", thaiName: "อิมปา", style: "elderly and formal" }],
};

const cases: EvalCase[] = [
  { id: "impa-1", label: "Impa one", mode: "dialogue", speaker: "Impa", source: "The Korok hides here." },
  { id: "screen-1", label: "Screen", mode: "screen", source: "Attack 52\nDurability 80" },
];

const BASELINE_RAW = "SPEAKER: Impa\nEN: The Korok hides here.\nTH: โคร็อกซ่อนอยู่ที่นี่";
const JUDGE_OK =
  '{"A":{"accuracy":4,"fluency":4,"voice":3,"glossary":5},"B":{"accuracy":5,"fluency":5,"voice":4,"glossary":5},"comment":"B is smoother"}';

const withExamples: GameProfile = {
  ...profile,
  examples: [{ speaker: "Impa", en: "Sit down.", th: "นั่งก่อนเถิด" }],
};

function setup(
  opts: { budget?: number; rand?: number; judgeText?: string; fail?: boolean; cases?: EvalCase[]; profile?: GameProfile } = {},
) {
  const calls: LlmRequest[] = [];
  const llm: LlmClient = {
    async *stream(req) {
      calls.push(req);
      if (opts.fail) throw new Error("boom");
      if (req.systemInstruction === JUDGE_SYSTEM) {
        yield { text: opts.judgeText ?? JUDGE_OK, usage: { inputTokens: 500, outputTokens: 50 } };
      } else {
        yield { text: BASELINE_RAW, usage: { inputTokens: 1000, outputTokens: 40 } };
      }
    },
  };
  const budget = new BudgetGuard({
    dailyBudgetUsd: opts.budget ?? 10,
    minIntervalMs: 10_000, // proves the eval kit is not throttled by the per-session limit
    pricing: { inputPerMillion: 0.3, outputPerMillion: 2.5 },
    utcOffsetMinutes: 420,
  });
  const svc = new EvalService({
    llm,
    profile: opts.profile ?? profile,
    budget,
    nameStyle: "thai",
    cases: opts.cases ?? cases,
    rand: () => opts.rand ?? 0.9,
  });
  return { svc, calls, budget };
}

describe("EvalService.pack", () => {
  it("lists every case with a ready-to-paste prompt (full variant)", () => {
    const { svc } = setup();
    const pack = svc.pack("full");
    expect(pack.map((p) => p.id)).toEqual(["impa-1", "screen-1"]);
    const p = pack[0]!;
    expect(p.label).toBe("Impa one");
    expect(p.mode).toBe("dialogue");
    expect(p.speaker).toBe("Impa");
    expect(p.source).toBe("The Korok hides here.");
    expect(p.prompt).toContain("Test Game");
    expect(p.prompt).toContain("Korok → โคร็อก");
    expect(p.prompt).toContain("Speaker shown on screen: Impa");
    expect(p.prompt).toContain("The Korok hides here.");
    expect(p.prompt).toContain("SPEAKER:");
  });

  it("keeps the pasted 'full' prompt free of the cached examples (smaller for phones)", () => {
    const { svc } = setup({ profile: withExamples });
    expect(svc.pack("full")[0]!.prompt).not.toContain("Examples of the expected voice");
  });

  it("gives Gemini the app's real prompt for the baseline, examples and caching included", async () => {
    const { svc, calls } = setup({ profile: withExamples });
    await svc.score({ caseId: "impa-1", variant: "full", output: "ก", judge: false });
    expect(calls[0]!.systemInstruction).toContain("Examples of the expected voice");
    expect(calls[0]!.cacheSystemInstruction).toBe(true);
    expect(calls[0]!.fallbackSystemInstruction).not.toContain("Examples of the expected voice");
  });

  it("uses the screen prompt for screen cases", () => {
    const { svc } = setup();
    expect(svc.pack("full")[1]!.prompt).toContain("SPEAKER: NONE");
  });

  it("compact variant is shorter, Thai-only and still carries the text", () => {
    const { svc } = setup();
    const full = svc.pack("full")[0]!.prompt;
    const compact = svc.pack("compact")[0]!.prompt;
    expect(compact.length).toBeLessThan(full.length);
    expect(compact).not.toContain("SPEAKER:");
    expect(compact).toContain("Speaker: Impa");
    expect(compact).toContain("The Korok hides here.");
    expect(compact).toContain("Korok → โคร็อก");
  });

  it("includes earlier boxes for continuation cases", () => {
    const { svc } = setup({
      cases: [{ id: "c2", label: "c2", mode: "dialogue", speaker: "Impa", source: "Next.", history: [{ en: "First.", th: "แรก" }] }],
    });
    expect(svc.pack("full")[0]!.prompt).toContain("First.");
    expect(svc.pack("compact")[0]!.prompt).toContain("แรก");
  });
});

describe("EvalService.score", () => {
  it("returns the parsed answer, rule violations and Gemini's baseline", async () => {
    const { svc } = setup();
    const r = await svc.score({ caseId: "impa-1", variant: "full", output: "โคร็อกซ่อนอยู่ตรงนี้" });
    expect(r.parsed.th).toBe("โคร็อกซ่อนอยู่ตรงนี้");
    expect(r.violations).toEqual([]);
    expect(r.baseline.th).toBe("โคร็อกซ่อนอยู่ที่นี่");
    expect(r.baseline.raw).toBe(BASELINE_RAW);
  });

  it("accepts answers in the full protocol too", async () => {
    const { svc } = setup();
    const r = await svc.score({ caseId: "impa-1", variant: "full", output: BASELINE_RAW, judge: false });
    expect(r.parsed.th).toBe("โคร็อกซ่อนอยู่ที่นี่");
    expect(r.parsed.speaker).toBe("Impa");
  });

  it("reports rule violations for the candidate", async () => {
    const { svc } = setup();
    const r = await svc.score({ caseId: "impa-1", variant: "full", output: "ซ่อนอยู่ค่ะ" });
    const kinds = r.violations.map((v) => v.kind);
    expect(kinds).toContain("glossary_missing");
    expect(kinds).toContain("forbidden_register");
  });

  it("maps the judge's A/B back to candidate/baseline (not flipped)", async () => {
    const { svc, calls } = setup({ rand: 0.9 });
    const r = await svc.score({ caseId: "impa-1", variant: "full", output: "โคร็อกซ่อนอยู่ตรงนี้" });
    expect(r.judge?.candidate).toEqual({ accuracy: 4, fluency: 4, voice: 3, glossary: 5 });
    expect(r.judge?.baseline).toEqual({ accuracy: 5, fluency: 5, voice: 4, glossary: 5 });
    expect(r.judge?.comment).toBe("B is smoother");
    const judgeReq = calls.find((c) => c.systemInstruction === JUDGE_SYSTEM)!;
    expect(judgeReq.userPrompt.indexOf("โคร็อกซ่อนอยู่ตรงนี้")).toBeLessThan(judgeReq.userPrompt.indexOf("โคร็อกซ่อนอยู่ที่นี่"));
  });

  it("randomly flips the order so the judge cannot favour position", async () => {
    const { svc, calls } = setup({ rand: 0.1 });
    const r = await svc.score({ caseId: "impa-1", variant: "full", output: "โคร็อกซ่อนอยู่ตรงนี้" });
    const judgeReq = calls.find((c) => c.systemInstruction === JUDGE_SYSTEM)!;
    expect(judgeReq.userPrompt.indexOf("โคร็อกซ่อนอยู่ที่นี่")).toBeLessThan(judgeReq.userPrompt.indexOf("โคร็อกซ่อนอยู่ตรงนี้"));
    expect(r.judge?.candidate).toEqual({ accuracy: 5, fluency: 5, voice: 4, glossary: 5 });
  });

  it("generates the baseline once per case and reuses it", async () => {
    const { svc, calls } = setup();
    await svc.score({ caseId: "impa-1", variant: "full", output: "ก" });
    await svc.score({ caseId: "impa-1", variant: "compact", output: "ข" });
    // 1 baseline + 2 judge calls
    expect(calls).toHaveLength(3);
    expect(calls.filter((c) => c.systemInstruction !== JUDGE_SYSTEM)).toHaveLength(1);
  });

  it("uses the app's real prompt for the baseline (screen case)", async () => {
    const { svc, calls } = setup();
    await svc.score({ caseId: "screen-1", variant: "full", output: "ก\nข", judge: false });
    expect(calls[0]!.systemInstruction).toContain("SPEAKER: NONE");
    expect(calls[0]!.maxOutputTokens).toBeGreaterThanOrEqual(1000);
  });

  it("skips the judge when asked", async () => {
    const { svc, calls } = setup();
    const r = await svc.score({ caseId: "impa-1", variant: "full", output: "ก", judge: false });
    expect(r.judge).toBeUndefined();
    expect(calls).toHaveLength(1);
  });

  it("survives an unparseable judge answer", async () => {
    const { svc } = setup({ judgeText: "I cannot do that" });
    const r = await svc.score({ caseId: "impa-1", variant: "full", output: "ก" });
    expect(r.judge).toBeUndefined();
    expect(r.judgeError).toBeTruthy();
    expect(r.violations.length).toBeGreaterThan(0); // the rule checks still came back
  });

  it("charges the budget for the model calls and reports the cost", async () => {
    const { svc, budget } = setup();
    const r = await svc.score({ caseId: "impa-1", variant: "full", output: "ก" });
    expect(budget.snapshot().calls).toBe(2);
    expect(r.costUsd).toBeGreaterThan(0);
  });

  it("is not blocked by the per-session rate limit", async () => {
    const { svc } = setup();
    await svc.score({ caseId: "impa-1", variant: "full", output: "ก" });
    await expect(svc.score({ caseId: "screen-1", variant: "full", output: "ก\nข" })).resolves.toBeDefined();
  });

  it("rejects an unknown case without calling the model", async () => {
    const { svc, calls } = setup();
    const err = await svc.score({ caseId: "nope", variant: "full", output: "ก" }).catch((e) => e);
    expect(err).toBeInstanceOf(EvalError);
    expect(err.code).toBe("unknown_case");
    expect(calls).toHaveLength(0);
  });

  it("refuses once the daily budget is spent, without calling the model", async () => {
    const { svc, calls } = setup({ budget: 0 });
    const err = await svc.score({ caseId: "impa-1", variant: "full", output: "ก" }).catch((e) => e);
    expect(err.code).toBe("budget_exceeded");
    expect(calls).toHaveLength(0);
  });

  it("wraps model failures", async () => {
    const { svc } = setup({ fail: true });
    const err = await svc.score({ caseId: "impa-1", variant: "full", output: "ก" }).catch((e) => e);
    expect(err).toBeInstanceOf(EvalError);
    expect(err.code).toBe("upstream_error");
  });
});
