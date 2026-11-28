import { describe, it, expect, vi, afterEach } from "vitest";
import { BudgetGuard, type SpendStore } from "./budget";

const PRICING = { inputPerMillion: 1_000_000, outputPerMillion: 1_000_000 }; // 1 token = $1, so costs are easy to read
const DAY = 86_400_000;

function memoryStore(initial: Record<string, { usd: number; calls: number }> = {}) {
  const data = { ...initial };
  const adds: Array<{ id: string; day: string; usd: number; calls: number }> = [];
  let failNext = 0;
  const store: SpendStore = {
    async load(id, day) {
      return data[`${id}/${day}`] ?? { usd: 0, calls: 0 };
    },
    async add(id, day, delta) {
      if (failNext > 0) {
        failNext -= 1;
        throw new Error("store down");
      }
      const key = `${id}/${day}`;
      const cur = data[key] ?? { usd: 0, calls: 0 };
      data[key] = { usd: cur.usd + delta.usd, calls: cur.calls + delta.calls };
      adds.push({ id, day, ...delta });
    },
  };
  return { store, data, adds, failNext: (n: number) => (failNext = n) };
}

function guard(store: SpendStore, now: () => number, over: Partial<ConstructorParameters<typeof BudgetGuard>[0]> = {}) {
  return new BudgetGuard({
    dailyBudgetUsd: 10,
    minIntervalMs: 0,
    pricing: PRICING,
    utcOffsetMinutes: 0,
    now,
    store,
    accountId: "mon",
    flushDelayMs: 1000,
    ...over,
  });
}

afterEach(() => vi.useRealTimers());

describe("BudgetGuard persistence", () => {
  it("picks up what was already spent today, so a restart does not reset the cap", async () => {
    const { store } = memoryStore({ "mon/1970-01-02": { usd: 8.5, calls: 40 } });
    const g = guard(store, () => DAY + 1000);
    await g.init();
    expect(g.snapshot()).toMatchObject({ spentUsd: 8.5, calls: 40 });
    g.record({ inputTokens: 1, outputTokens: 0 });
    expect(g.checkBudgetOnly().ok).toBe(true);
    g.record({ inputTokens: 1, outputTokens: 0 });
    expect(g.checkBudgetOnly()).toMatchObject({ ok: false, reason: "budget_exceeded" });
  });

  it("starts from zero on a new day", async () => {
    const { store } = memoryStore({ "mon/1970-01-01": { usd: 9.9, calls: 99 } });
    const g = guard(store, () => DAY + 1000); // 1970-01-02
    await g.init();
    expect(g.snapshot().spentUsd).toBe(0);
  });

  it("writes new spend to the store shortly after it happens, in one batch", async () => {
    vi.useFakeTimers();
    const { store, adds } = memoryStore();
    const g = guard(store, () => DAY + 1000);
    g.record({ inputTokens: 1, outputTokens: 1 });
    g.record({ inputTokens: 1, outputTokens: 0 });
    expect(adds).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1100);
    expect(adds).toEqual([{ id: "mon", day: "1970-01-02", usd: 3, calls: 2 }]);
  });

  it("flush() writes immediately and only once", async () => {
    const { store, adds } = memoryStore();
    const g = guard(store, () => DAY + 1000);
    g.record({ inputTokens: 2, outputTokens: 0 });
    await g.flush();
    await g.flush();
    expect(adds).toEqual([{ id: "mon", day: "1970-01-02", usd: 2, calls: 1 }]);
  });

  it("keeps the unsaved spend and retries when the store fails", async () => {
    const errors: unknown[] = [];
    const { store, adds, failNext } = memoryStore();
    const g = guard(store, () => DAY + 1000, { onStoreError: (e) => errors.push(e) });
    g.record({ inputTokens: 2, outputTokens: 0 });
    failNext(1);
    await g.flush();
    expect(errors).toHaveLength(1);
    g.record({ inputTokens: 1, outputTokens: 0 });
    await g.flush();
    expect(adds).toEqual([{ id: "mon", day: "1970-01-02", usd: 3, calls: 2 }]);
  });

  it("files spend under the day it happened, even if the flush comes after midnight", async () => {
    let t = DAY + 1000;
    const { store, adds } = memoryStore();
    const g = guard(store, () => t);
    g.record({ inputTokens: 2, outputTokens: 0 });
    t += DAY;
    await g.flush();
    expect(adds).toEqual([{ id: "mon", day: "1970-01-02", usd: 2, calls: 1 }]);
    expect(g.snapshot().spentUsd).toBe(0);
  });

  it("carries on with an empty count if the store cannot be read, and says so", async () => {
    const errors: unknown[] = [];
    const store: SpendStore = {
      load: async () => {
        throw new Error("no access");
      },
      add: async () => {},
    };
    const g = guard(store, () => DAY, { onStoreError: (e) => errors.push(e) });
    await g.init();
    expect(g.snapshot().spentUsd).toBe(0);
    expect(errors).toHaveLength(1);
  });

  it("behaves as before without a store", async () => {
    const g = new BudgetGuard({ dailyBudgetUsd: 1, minIntervalMs: 0, pricing: PRICING, utcOffsetMinutes: 0 });
    await g.init();
    await g.flush();
    g.record({ inputTokens: 1, outputTokens: 0 });
    expect(g.snapshot().calls).toBe(1);
  });
});
