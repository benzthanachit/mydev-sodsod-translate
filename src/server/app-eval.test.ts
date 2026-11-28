import { describe, it, expect } from "vitest";
import { createApp } from "./app";
import { BudgetGuard } from "./budget";
import { SessionStore } from "./history";
import { EvalError, type EvalVariant, type PackItem, type ScoreInput, type ScoreResult } from "./eval/service";

const item: PackItem = { id: "impa-1", label: "Impa", mode: "dialogue", speaker: "Impa", source: "Hi.", prompt: "P" };
const result: ScoreResult = {
  caseId: "impa-1",
  variant: "full",
  parsed: { en: "", th: "สวัสดี" },
  violations: [],
  baseline: { th: "สวัสดี", raw: "TH: สวัสดี" },
  costUsd: 0.001,
};

function setup(opts: { secret?: string; evaluator?: boolean; scoreError?: EvalError } = {}) {
  const packCalls: EvalVariant[] = [];
  const scoreCalls: ScoreInput[] = [];
  const evaluator =
    opts.evaluator === false
      ? undefined
      : {
          pack: (v: EvalVariant) => {
            packCalls.push(v);
            return [item];
          },
          score: async (input: ScoreInput) => {
            scoreCalls.push(input);
            if (opts.scoreError) throw opts.scoreError;
            return result;
          },
        };
  const app = createApp({
    translator: { translate: () => (async function* () {})() },
    budget: new BudgetGuard({ dailyBudgetUsd: 1, minIntervalMs: 0, pricing: { inputPerMillion: 1, outputPerMillion: 1 }, utcOffsetMinutes: 0 }),
    sessions: new SessionStore({ maxTurns: 1, idleTtlMs: 1000 }),
    config: { appSecret: opts.secret, maxImageBytes: 1000, geminiModel: "m" },
    evaluator,
  });
  return { app, packCalls, scoreCalls };
}

const post = (app: ReturnType<typeof createApp>, body: unknown, headers: Record<string, string> = {}) =>
  app.request("/api/eval/score", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

const ok = { caseId: "impa-1", variant: "full", output: "สวัสดี" };

describe("GET /api/eval/pack", () => {
  it("does not exist when no evaluator is configured", async () => {
    const { app } = setup({ evaluator: false });
    expect((await app.request("/api/eval/pack")).status).toBe(404);
  });

  it("returns the full-variant pack by default", async () => {
    const { app, packCalls } = setup();
    const res = await app.request("/api/eval/pack");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ variant: "full", cases: [item] });
    expect(packCalls).toEqual(["full"]);
  });

  it("supports the compact variant", async () => {
    const { app, packCalls } = setup();
    const res = await app.request("/api/eval/pack?variant=compact");
    expect(((await res.json()) as { variant: string }).variant).toBe("compact");
    expect(packCalls).toEqual(["compact"]);
  });

  it("400s on an unknown variant", async () => {
    const { app } = setup();
    expect((await app.request("/api/eval/pack?variant=huge")).status).toBe(400);
  });

  it("requires the shared secret", async () => {
    const { app } = setup({ secret: "s" });
    expect((await app.request("/api/eval/pack")).status).toBe(401);
    expect((await app.request("/api/eval/pack", { headers: { "x-app-secret": "s" } })).status).toBe(200);
  });
});

describe("POST /api/eval/score", () => {
  it("requires the shared secret", async () => {
    const { app } = setup({ secret: "s" });
    expect((await post(app, ok)).status).toBe(401);
  });

  it("passes the parsed request to the evaluator and returns its result", async () => {
    const { app, scoreCalls } = setup();
    const res = await post(app, { ...ok, variant: "compact", judge: false });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(result);
    expect(scoreCalls[0]).toEqual({ caseId: "impa-1", variant: "compact", output: "สวัสดี", judge: false });
  });

  it("defaults the variant to full and leaves judge unset", async () => {
    const { app, scoreCalls } = setup();
    await post(app, { caseId: "impa-1", output: "ก" });
    expect(scoreCalls[0]).toEqual({ caseId: "impa-1", variant: "full", output: "ก", judge: undefined });
  });

  it("400s on malformed or incomplete bodies", async () => {
    const { app } = setup();
    expect((await post(app, "{nope")).status).toBe(400);
    expect((await post(app, { output: "ก" })).status).toBe(400);
    expect((await post(app, { caseId: "bad id!", output: "ก" })).status).toBe(400);
    expect((await post(app, { caseId: "impa-1" })).status).toBe(400);
    expect((await post(app, { caseId: "impa-1", output: "" })).status).toBe(400);
    expect((await post(app, { caseId: "impa-1", output: "x".repeat(6001) })).status).toBe(400);
    expect((await post(app, { ...ok, variant: "huge" })).status).toBe(400);
    expect((await post(app, { ...ok, judge: "yes" })).status).toBe(400);
  });

  it("maps an unknown case to 404", async () => {
    const { app } = setup({ scoreError: new EvalError("unknown_case", "Unknown case") });
    const res = await post(app, ok);
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({ error: "unknown_case" });
  });

  it("maps an exhausted budget to 429 with Retry-After", async () => {
    const { app } = setup({ scoreError: new EvalError("budget_exceeded", "no money", 61_000) });
    const res = await post(app, ok);
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("61");
    expect(await res.json()).toMatchObject({ error: "budget_exceeded" });
  });

  it("maps model failures to 502", async () => {
    const { app } = setup({ scoreError: new EvalError("upstream_error", "boom") });
    expect((await post(app, ok)).status).toBe(502);
  });
});
