import { describe, it, expect } from "vitest";
import { SystemPromptCache, isUncacheableError, type CacheApi } from "./prompt-cache";

function setup(script: Array<"ok" | Error> = []) {
  let t = 1_000_000;
  const created: Array<{ model: string; systemInstruction: string; ttlSeconds: number }> = [];
  const written: Array<number | undefined> = [];
  let n = 0;
  let gate: Promise<void> | undefined;
  let release: () => void = () => {};

  const api: CacheApi = {
    async create(args) {
      created.push(args);
      if (gate) {
        const g = gate;
        gate = undefined;
        await g; // a slow creation, to prove callers are not made to wait for it
      }
      const next = script.shift() ?? "ok";
      if (next !== "ok") throw next;
      n += 1;
      return { name: `cache-${n}`, totalTokens: 4675 };
    },
  };
  const cache = new SystemPromptCache(api, {
    ttlSeconds: 1800,
    refreshBeforeMs: 120_000,
    minServeMs: 10_000,
    failureCooldownMs: 60_000,
    now: () => t,
    onBackgroundCreate: (tokens) => written.push(tokens),
  });
  return {
    cache,
    created,
    written,
    advance: (ms: number) => (t += ms),
    /** Make the next creation hang until release() is called. */
    hold: () => {
      gate = new Promise<void>((res) => (release = res));
    },
    release: () => release(),
  };
}

const MODEL = "gemini-test";
const SYS = "a long, stable system prompt";

describe("SystemPromptCache", () => {
  it("creates a cache on first use and says so, with its size", async () => {
    const { cache, created } = setup();
    const h = await cache.get(MODEL, SYS);
    expect(h).toEqual({ name: "cache-1", created: true, tokens: 4675 });
    expect(created).toEqual([{ model: MODEL, systemInstruction: SYS, ttlSeconds: 1800 }]);
  });

  it("reuses the cache while it is alive", async () => {
    const { cache, created, advance } = setup();
    await cache.get(MODEL, SYS);
    advance(600_000);
    const h = await cache.get(MODEL, SYS);
    expect(h?.name).toBe("cache-1");
    expect(h?.created).toBe(false);
    expect(created).toHaveLength(1);
  });

  it("keeps separate caches per model and per prompt", async () => {
    const { cache, created } = setup();
    await cache.get(MODEL, SYS);
    await cache.get("other-model", SYS);
    await cache.get(MODEL, SYS + "!");
    expect(created).toHaveLength(3);
  });

  it("shares one creation between concurrent callers", async () => {
    const { cache, created } = setup();
    const results = await Promise.all([cache.get(MODEL, SYS), cache.get(MODEL, SYS), cache.get(MODEL, SYS)]);
    expect(created).toHaveLength(1);
    expect(results.every((r) => r?.name === "cache-1")).toBe(true);
    expect(results.filter((r) => r?.created).length).toBe(1);
  });

  it("gives up for good when the prompt is below the provider's minimum size", async () => {
    const { cache, created, advance } = setup([
      new Error("The cached content is of 2013 tokens. The minimum token count to start explicit caching is 4096."),
    ]);
    expect(await cache.get(MODEL, SYS)).toBeUndefined();
    advance(10 * 60_000);
    expect(await cache.get(MODEL, SYS)).toBeUndefined();
    expect(created).toHaveLength(1);
  });

  it("backs off after other failures, then tries again", async () => {
    const { cache, created, advance } = setup([new Error("503 unavailable")]);
    expect(await cache.get(MODEL, SYS)).toBeUndefined();
    advance(30_000);
    expect(await cache.get(MODEL, SYS)).toBeUndefined(); // still cooling down
    expect(created).toHaveLength(1);
    advance(31_000);
    expect(await cache.get(MODEL, SYS)).toMatchObject({ name: "cache-1", created: true });
    expect(created).toHaveLength(2);
  });

  it("forgets a cache that the provider says is gone", async () => {
    const { cache, created } = setup();
    const first = await cache.get(MODEL, SYS);
    cache.invalidate(first!.name);
    const second = await cache.get(MODEL, SYS);
    expect(second).toMatchObject({ name: "cache-2", created: true });
    expect(created).toHaveLength(2);
  });

  it("ignores invalidation of an unknown name", async () => {
    const { cache, created } = setup();
    await cache.get(MODEL, SYS);
    cache.invalidate("nope");
    await cache.get(MODEL, SYS);
    expect(created).toHaveLength(1);
  });
});

describe("SystemPromptCache background refresh", () => {
  it("answers with the still-valid cache at once and builds the next one in the background", async () => {
    const { cache, created, advance, hold, release } = setup();
    await cache.get(MODEL, SYS);
    advance(1_700_000); // 100s left: inside the 120s refresh window, well above the 10s floor
    hold(); // the replacement is slow to build

    const served = await cache.get(MODEL, SYS); // must not wait for the slow creation
    expect(served).toEqual({ name: "cache-1", created: false, tokens: 4675 });
    expect(created).toHaveLength(2); // the refresh was started

    release();
    await cache.whenIdle();
    expect(await cache.get(MODEL, SYS)).toMatchObject({ name: "cache-2", created: false });
    expect(created).toHaveLength(2);
  });

  it("starts only one refresh at a time", async () => {
    const { cache, created, advance, hold, release } = setup();
    await cache.get(MODEL, SYS);
    advance(1_700_000);
    hold();
    await Promise.all([cache.get(MODEL, SYS), cache.get(MODEL, SYS), cache.get(MODEL, SYS)]);
    expect(created).toHaveLength(2);
    release();
    await cache.whenIdle();
  });

  it("reports the background write so its cost can be counted", async () => {
    const { cache, written, advance } = setup();
    await cache.get(MODEL, SYS);
    expect(written).toEqual([]); // a foreground creation is reported through the handle instead
    advance(1_700_000);
    await cache.get(MODEL, SYS);
    await cache.whenIdle();
    expect(written).toEqual([4675]);
  });

  it("keeps serving the old cache if the refresh fails, and does not hammer the provider", async () => {
    const { cache, created, advance } = setup(["ok", new Error("503 unavailable")]);
    await cache.get(MODEL, SYS);
    advance(1_700_000);
    expect((await cache.get(MODEL, SYS))?.name).toBe("cache-1");
    await cache.whenIdle(); // the refresh failed
    advance(20_000);
    expect((await cache.get(MODEL, SYS))?.name).toBe("cache-1"); // still the old one
    expect(created).toHaveLength(2); // no retry inside the cooldown
    advance(41_000); // cooldown over, but the old cache has ~39s left
    await cache.get(MODEL, SYS);
    await cache.whenIdle();
    expect(created).toHaveLength(3);
  });

  it("builds a new cache in the foreground once the old one is about to expire", async () => {
    const { cache, created, advance } = setup(["ok", new Error("503 unavailable")]);
    await cache.get(MODEL, SYS);
    advance(1_700_000);
    await cache.get(MODEL, SYS);
    await cache.whenIdle(); // refresh failed
    advance(95_000); // 5s left: below the 10s floor, too risky to serve
    const h = await cache.get(MODEL, SYS);
    expect(h).toMatchObject({ name: "cache-2", created: true });
    expect(created).toHaveLength(3);
  });

  it("waits for a refresh already under way instead of building a second one when the old cache is about to expire", async () => {
    const { cache, created, advance, hold, release } = setup();
    await cache.get(MODEL, SYS);
    advance(1_700_000);
    hold();
    await cache.get(MODEL, SYS); // starts the slow refresh
    advance(95_000); // 5s left on the old cache
    const waiting = cache.get(MODEL, SYS);
    release();
    const h = await waiting;
    expect(h?.name).toBe("cache-2");
    expect(created).toHaveLength(2);
  });
});

describe("isUncacheableError", () => {
  it("recognises the minimum-size error", () => {
    expect(isUncacheableError(new Error("The minimum token count to start explicit caching is 4096."))).toBe(true);
    expect(isUncacheableError(new Error("MINIMUM TOKEN COUNT"))).toBe(true);
  });

  it("does not treat ordinary failures as permanent", () => {
    expect(isUncacheableError(new Error("503 unavailable"))).toBe(false);
    expect(isUncacheableError("boom")).toBe(false);
  });
});

describe("SystemPromptCache invalidation after a refresh", () => {
  it("does not throw away the newer cache when the older one is reported gone", async () => {
    const { cache, created, advance } = setup();
    const first = await cache.get(MODEL, SYS);
    advance(1_700_000);
    await cache.get(MODEL, SYS); // starts the background refresh -> cache-2
    await cache.whenIdle();
    cache.invalidate(first!.name); // the provider says the OLD cache is gone
    expect((await cache.get(MODEL, SYS))?.name).toBe("cache-2"); // the new one survives
    expect(created).toHaveLength(2);
  });
});
