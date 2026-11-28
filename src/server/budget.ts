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

/** Durable spend totals per account and day, so a restart cannot reset the daily cap. */
export interface SpendStore {
  load(accountId: string, day: string): Promise<{ usd: number; calls: number }>;
  /** Adds to the day's totals (atomically, so it is safe to call from any instance). */
  add(accountId: string, day: string, delta: { usd: number; calls: number }): Promise<void>;
}

export interface BudgetGuardOptions {
  dailyBudgetUsd: number;
  /** Minimum gap between two calls from the same session. */
  minIntervalMs: number;
  pricing: Pricing;
  /** Offset of the local day boundary from UTC (Bangkok = 420). */
  utcOffsetMinutes: number;
  now?: () => number;
  /** Where spend is kept between restarts. Without one the count lives in memory only. */
  store?: SpendStore;
  /** Which account's totals this guard keeps in the store. */
  accountId?: string;
  /** New spend is written to the store this long after it happens (batched). */
  flushDelayMs?: number;
  /** The store is a safety net, not a dependency: its failures are reported here and never block a call. */
  onStoreError?: (err: unknown) => void;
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
  private readonly o: BudgetGuardOptions & { now: () => number };
  private readonly pending = new Map<string, { usd: number; calls: number }>();
  private timer?: ReturnType<typeof setTimeout>;
  private spentUsd = 0;
  private calls = 0;
  private dayKey: number;
  private readonly lastStart = new Map<string, number>();

  constructor(opts: BudgetGuardOptions) {
    this.o = { ...opts, now: opts.now ?? Date.now };
    this.dayKey = this.currentDay();
  }

  /** Load today's spend from the store. Call once before serving requests. */
  async init(): Promise<void> {
    const { store } = this.o;
    if (!store) return;
    this.rollover();
    try {
      const saved = await store.load(this.o.accountId ?? "owner", this.dayLabel());
      this.spentUsd += saved.usd;
      this.calls += saved.calls;
    } catch (err) {
      this.o.onStoreError?.(err); // carry on counting from zero rather than refuse to translate
    }
  }

  /** Write any spend not yet saved. Also called on shutdown. */
  async flush(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = undefined;
    const { store } = this.o;
    if (!store || this.pending.size === 0) return;
    const batch = [...this.pending];
    this.pending.clear();
    for (const [day, delta] of batch) {
      try {
        await store.add(this.o.accountId ?? "owner", day, delta);
      } catch (err) {
        const again = this.pending.get(day) ?? { usd: 0, calls: 0 };
        this.pending.set(day, { usd: again.usd + delta.usd, calls: again.calls + delta.calls });
        this.o.onStoreError?.(err);
        this.scheduleFlush();
      }
    }
  }

  private scheduleFlush(): void {
    if (!this.o.store || this.timer) return;
    this.timer = setTimeout(() => void this.flush(), this.o.flushDelayMs ?? 5000);
    this.timer.unref?.();
  }

  private dayLabel(): string {
    return new Date(this.dayKey * DAY_MS).toISOString().slice(0, 10);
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
    if (this.o.store) {
      const day = this.dayLabel();
      const p = this.pending.get(day) ?? { usd: 0, calls: 0 };
      this.pending.set(day, { usd: p.usd + cost, calls: p.calls + 1 });
      this.scheduleFlush();
    }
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
