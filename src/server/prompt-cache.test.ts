import { describe, it, expect } from "vitest";
import { SystemPromptCache, isUncacheableError, type CacheApi } from "./prompt-cache";

function setup(script: Array<"ok" | Error> = []) {
  let t = 1_000_000;
  const created: Array<{ model: string; systemInstruction: string; ttlSeconds: number }> = [];
  let n = 0;
  const api: CacheApi = {
    async create(args) {
      created.push(args);
      const next = script.shift() ?? "ok";
      if (next !== "ok") throw next;
      n += 1;
      return { name: `cache-${n}`, totalTokens: 4675 };
    },
  };
  const cache = new SystemPromptCache(api, {
    ttlSeconds: 1800,
    refreshBeforeMs: 120_000,
    failureCooldownMs: 60_000,
    now: () => t,
  });
  return { cache, created, advance: (ms: number) => (t += ms) };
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

  it("makes a fresh cache shortly before the old one expires", async () => {
    const { cache, created, advance } = setup();
    await cache.get(MODEL, SYS);
    advance(1_600_000); // 200s left: still fine
    expect((await cache.get(MODEL, SYS))?.created).toBe(false);
    advance(100_000); // 100s left: inside the 120s refresh window
    const h = await cache.get(MODEL, SYS);
    expect(h).toMatchObject({ name: "cache-2", created: true });
    expect(created).toHaveLength(2);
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
