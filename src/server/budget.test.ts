import { describe, it, expect } from "vitest";
import { BudgetGuard, estimateCostUsd } from "./budget";

const pricing = { inputPerMillion: 0.3, outputPerMillion: 2.5 };

function makeGuard(over: Partial<ConstructorParameters<typeof BudgetGuard>[0]> = {}) {
  let t = Date.UTC(2026, 10, 28, 5, 0, 0); // 12:00 in Bangkok (UTC+7)
  const guard = new BudgetGuard({
    dailyBudgetUsd: 0.01,
    minIntervalMs: 1000,
    pricing,
    utcOffsetMinutes: 7 * 60,
    now: () => t,
    ...over,
  });
  return { guard, advance: (ms: number) => (t += ms) };
}

describe("estimateCostUsd", () => {
  it("prices input and output tokens per million", () => {
    const cost = estimateCostUsd({ inputTokens: 1_000_000, outputTokens: 1_000_000 }, pricing);
    expect(cost).toBeCloseTo(2.8, 10);
  });

  it("bills cached input tokens at the cached rate", () => {
    const p = { ...pricing, cachedInputPerMillion: 0.03 };
    const cost = estimateCostUsd({ inputTokens: 1000, outputTokens: 0, cachedTokens: 600 }, p);
    expect(cost).toBeCloseTo((400 * 0.3 + 600 * 0.03) / 1e6, 12);
  });

  it("treats cached tokens as normal input when no cached rate is configured", () => {
    const cost = estimateCostUsd({ inputTokens: 1000, outputTokens: 0, cachedTokens: 600 }, pricing);
    expect(cost).toBeCloseTo((1000 * 0.3) / 1e6, 12);
  });

  it("never lets cached tokens exceed the input total", () => {
    const p = { ...pricing, cachedInputPerMillion: 0.03 };
    const cost = estimateCostUsd({ inputTokens: 100, outputTokens: 0, cachedTokens: 900 }, p);
    expect(cost).toBeCloseTo((100 * 0.03) / 1e6, 12);
  });

  it("bills tokens written into a new cache at the normal input rate", () => {
    const cost = estimateCostUsd({ inputTokens: 100, outputTokens: 0, cacheWriteTokens: 5000 }, pricing);
    expect(cost).toBeCloseTo((5100 * 0.3) / 1e6, 12);
  });

  it("is zero for zero usage", () => {
    expect(estimateCostUsd({ inputTokens: 0, outputTokens: 0 }, pricing)).toBe(0);
  });
});

describe("BudgetGuard", () => {
  it("allows the first request", () => {
    const { guard } = makeGuard();
    expect(guard.check("s1")).toEqual({ ok: true });
  });

  it("rate limits a session that calls again too quickly", () => {
    const { guard, advance } = makeGuard({ minIntervalMs: 1000 });
    guard.markStart("s1");
    advance(300);
    const r = guard.check("s1");
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.reason).toBe("rate_limited");
      expect(r.retryAfterMs).toBe(700);
    }
  });

  it("allows again once the interval has passed", () => {
    const { guard, advance } = makeGuard({ minIntervalMs: 1000 });
    guard.markStart("s1");
    advance(1000);
    expect(guard.check("s1").ok).toBe(true);
  });

  it("rate limits per session, not globally", () => {
    const { guard } = makeGuard();
    guard.markStart("s1");
    expect(guard.check("s2").ok).toBe(true);
  });

  it("blocks everything once the daily budget is spent", () => {
    const { guard } = makeGuard({ dailyBudgetUsd: 0.01 });
    guard.record({ inputTokens: 0, outputTokens: 4000 }); // 4000 * 2.5/1M = 0.01
    const r = guard.check("s1");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe("budget_exceeded");
  });

  it("accumulates spend across calls", () => {
    const { guard } = makeGuard();
    guard.record({ inputTokens: 1000, outputTokens: 100 });
    guard.record({ inputTokens: 1000, outputTokens: 100 });
    expect(guard.snapshot().spentUsd).toBeCloseTo(2 * (1000 * 0.3 + 100 * 2.5) / 1e6, 10);
    expect(guard.snapshot().calls).toBe(2);
  });

  it("resets the budget at local midnight (Bangkok time)", () => {
    const { guard, advance } = makeGuard({ dailyBudgetUsd: 0.01 });
    guard.record({ inputTokens: 0, outputTokens: 4000 });
    expect(guard.check("s1").ok).toBe(false);
    advance(12 * 3600 * 1000 + 1000); // 12:00 -> just past 00:00 next day
    expect(guard.check("s1").ok).toBe(true);
    expect(guard.snapshot().spentUsd).toBe(0);
  });

  it("does not reset within the same local day", () => {
    const { guard, advance } = makeGuard({ dailyBudgetUsd: 0.01 });
    guard.record({ inputTokens: 0, outputTokens: 4000 });
    advance(11 * 3600 * 1000); // 23:00 same day
    expect(guard.check("s1").ok).toBe(false);
  });

  it("checkBudgetOnly ignores the per-session rate limit", () => {
    const { guard } = makeGuard({ minIntervalMs: 10_000 });
    guard.markStart("s1");
    expect(guard.check("s1").ok).toBe(false);
    expect(guard.checkBudgetOnly().ok).toBe(true);
  });

  it("checkBudgetOnly still blocks once the daily budget is spent", () => {
    const { guard } = makeGuard({ dailyBudgetUsd: 0.01 });
    guard.record({ inputTokens: 0, outputTokens: 4000 });
    const r = guard.checkBudgetOnly();
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe("budget_exceeded");
  });

  it("exposes the budget and a remaining amount in the snapshot", () => {
    const { guard } = makeGuard({ dailyBudgetUsd: 1 });
    guard.record({ inputTokens: 1_000_000, outputTokens: 0 });
    const s = guard.snapshot();
    expect(s.dailyBudgetUsd).toBe(1);
    expect(s.remainingUsd).toBeCloseTo(0.7, 10);
  });
});
