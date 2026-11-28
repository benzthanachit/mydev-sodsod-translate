import type { Usage } from "./types";

export interface Pricing {
  inputPerMillion: number;
  outputPerMillion: number;
  /** Price of input tokens served from the prompt cache. Defaults to the normal input price. */
  cachedInputPerMillion?: number;
}

export function estimateCostUsd(usage: Usage, pricing: Pricing): number {
  const cached = Math.min(usage.cachedTokens ?? 0, usage.inputTokens);
  const cachedRate = pricing.cachedInputPerMillion ?? pricing.inputPerMillion;
  const normalInput = usage.inputTokens - cached + (usage.cacheWriteTokens ?? 0);
  return (
    (normalInput * pricing.inputPerMillion + cached * cachedRate + usage.outputTokens * pricing.outputPerMillion) /
    1_000_000
  );
}

export interface BudgetGuardOptions {
  dailyBudgetUsd: number;
  /** Minimum gap between two calls from the same session. */
  minIntervalMs: number;
  pricing: Pricing;
  /** Offset of the local day boundary from UTC (Bangkok = 420). */
  utcOffsetMinutes: number;
  now?: () => number;
}

export type GuardResult =
  | { ok: true }
  | { ok: false; reason: "rate_limited" | "budget_exceeded"; retryAfterMs: number };

export interface BudgetSnapshot {
  spentUsd: number;
  calls: number;
  dailyBudgetUsd: number;
  remainingUsd: number;
}

const DAY_MS = 86_400_000;

/**
 * Protects the wallet: a per-session rate limit plus a daily spend cap.
 * State is in-memory, so run Cloud Run with max-instances=1 for the cap to be exact.
 */
export class BudgetGuard {
  private readonly o: Required<BudgetGuardOptions>;
  private spentUsd = 0;
  private calls = 0;
  private dayKey: number;
  private readonly lastStart = new Map<string, number>();

  constructor(opts: BudgetGuardOptions) {
    this.o = { ...opts, now: opts.now ?? Date.now };
    this.dayKey = this.currentDay();
  }

  check(sessionId: string): GuardResult {
    this.rollover();
    if (this.spentUsd >= this.o.dailyBudgetUsd) {
      return { ok: false, reason: "budget_exceeded", retryAfterMs: this.msUntilNextDay() };
    }
    const last = this.lastStart.get(sessionId);
    if (last !== undefined) {
      const elapsed = this.o.now() - last;
      if (elapsed < this.o.minIntervalMs) {
        return { ok: false, reason: "rate_limited", retryAfterMs: this.o.minIntervalMs - elapsed };
      }
    }
    return { ok: true };
  }

  /** Daily-budget check only (no per-session rate limit), for internal tooling such as the eval kit. */
  checkBudgetOnly(): GuardResult {
    this.rollover();
    if (this.spentUsd >= this.o.dailyBudgetUsd) {
      return { ok: false, reason: "budget_exceeded", retryAfterMs: this.msUntilNextDay() };
    }
    return { ok: true };
  }

  markStart(sessionId: string): void {
    const now = this.o.now();
    this.lastStart.set(sessionId, now);
    if (this.lastStart.size > 100) {
      for (const [id, t] of this.lastStart) {
        if (now - t > 3_600_000) this.lastStart.delete(id);
      }
    }
  }

  /** Record real token usage after a call; returns its cost. */
  record(usage: Usage): number {
    this.rollover();
    const cost = estimateCostUsd(usage, this.o.pricing);
    this.spentUsd += cost;
    this.calls += 1;
    return cost;
  }

  snapshot(): BudgetSnapshot {
    this.rollover();
    return {
      spentUsd: this.spentUsd,
      calls: this.calls,
      dailyBudgetUsd: this.o.dailyBudgetUsd,
      remainingUsd: Math.max(0, this.o.dailyBudgetUsd - this.spentUsd),
    };
  }

  private currentDay(): number {
    return Math.floor((this.o.now() + this.o.utcOffsetMinutes * 60_000) / DAY_MS);
  }

  private msUntilNextDay(): number {
    const local = this.o.now() + this.o.utcOffsetMinutes * 60_000;
    return DAY_MS - (local % DAY_MS);
  }

  private rollover(): void {
    const day = this.currentDay();
    if (day !== this.dayKey) {
      this.dayKey = day;
      this.spentUsd = 0;
      this.calls = 0;
    }
  }
}
