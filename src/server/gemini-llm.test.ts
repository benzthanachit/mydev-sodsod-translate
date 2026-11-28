import { describe, it, expect } from "vitest";
import { GeminiLlm, buildGenerateConfig, isCacheMissError, type AiLike } from "./gemini";
import type { LlmChunk, LlmRequest } from "./llm";

const FULL = "FULL prompt with examples";
const PLAIN = "plain prompt";

interface FakeOpts {
  /** Errors thrown by successive caches.create calls ("ok" = succeed). */
  createScript?: Array<"ok" | Error>;
  /**
   * What successive generate calls do: succeed ("ok"), throw before answering (an Error), never answer
   * until aborted ("hang"), answer then fail ("midfail"), or answer slowly ("slow").
   */
  generateScript?: Array<"ok" | "hang" | "midfail" | "slow" | Error>;
  cachedTokens?: number;
}

function fakeAi(opts: FakeOpts = {}) {
  const createCalls: any[] = [];
  const generateCalls: any[] = [];
  let n = 0;
  const ai: AiLike = {
    caches: {
      async create(params) {
        createCalls.push(params);
        const next = (opts.createScript ?? []).shift() ?? "ok";
        if (next !== "ok") throw next;
        n += 1;
        return { name: `cachedContents/${n}`, usageMetadata: { totalTokenCount: 4675 } };
      },
    },
    models: {
      async generateContentStream(params) {
        generateCalls.push(params);
        const next = (opts.generateScript ?? []).shift() ?? "ok";
        if (next === "hang") {
          const signal: AbortSignal | undefined = params.config?.abortSignal;
          return new Promise((_, reject) => {
            signal?.addEventListener("abort", () => reject(signal.reason ?? new Error("aborted")));
          });
        }
        if (next === "midfail") {
          return (async function* () {
            yield { text: "TH: สวั" };
            throw new Error("503 stream broke");
          })();
        }
        if (next === "slow") {
          return (async function* () {
            yield { text: "TH: สวัส" };
            await new Promise((r) => setTimeout(r, 80));
            yield { text: "ดี" };
          })();
        }
        if (next !== "ok") throw next;
        return (async function* () {
          yield { text: "TH: สวัสดี", usageMetadata: { promptTokenCount: 5000, candidatesTokenCount: 20, cachedContentTokenCount: opts.cachedTokens } };
        })();
      },
    },
  };
  return { ai, createCalls, generateCalls };
}

function makeLlm(
  opts: FakeOpts & {
    cache?: { enabled: boolean; ttlSeconds: number };
    fallbackModel?: string;
    firstChunkTimeoutMs?: number;
    onFallback?: (info: { from: string; to: string; reason: string }) => void;
  } = {},
) {
  const f = fakeAi(opts);
  const llm = new GeminiLlm(
    {
      model: "gemini-test",
      auth: { kind: "apiKey", apiKey: "x" },
      mediaResolution: "medium",
      cache: opts.cache ?? { enabled: true, ttlSeconds: 1800 },
      fallbackModel: opts.fallbackModel,
      firstChunkTimeoutMs: opts.firstChunkTimeoutMs,
      onFallback: opts.onFallback,
    },
    { ai: f.ai },
  );
  return { llm, ...f };
}

const cacheable = (over: Partial<LlmRequest> = {}): LlmRequest => ({
  systemInstruction: FULL,
  fallbackSystemInstruction: PLAIN,
  cacheSystemInstruction: true,
  userPrompt: "translate",
  ...over,
});

async function collect(it: AsyncIterable<LlmChunk>): Promise<LlmChunk[]> {
  const out: LlmChunk[] = [];
  for await (const c of it) out.push(c);
  return out;
}

describe("buildGenerateConfig", () => {
  const settings = { maxOutputTokens: 600, mediaResolution: "medium" as const };

  it("sends the system instruction inline when there is no cache", () => {
    const c = buildGenerateConfig({ model: "gemini-3.5-flash-lite", system: "SYS", settings });
    expect(c.systemInstruction).toBe("SYS");
    expect(c.cachedContent).toBeUndefined();
    expect(c.maxOutputTokens).toBe(600);
  });

  it("references the cache instead of repeating the system instruction", () => {
    const c = buildGenerateConfig({ model: "gemini-3.5-flash-lite", cachedContent: "cachedContents/1", settings });
    expect(c.cachedContent).toBe("cachedContents/1");
    expect(c.systemInstruction).toBeUndefined();
  });

  it("keeps thinking off and the image detail in both cases", () => {
    const c = buildGenerateConfig({ model: "gemini-3.5-flash-lite", cachedContent: "x", settings });
    expect(c.thinkingConfig).toBeDefined();
    expect(c.mediaResolution).toBeDefined();
  });
});

describe("isCacheMissError", () => {
  it("recognises errors about a missing or expired cache", () => {
    expect(isCacheMissError(new Error("CachedContent not found (or permission denied)"))).toBe(true);
    expect(isCacheMissError(new Error("Cache content projects/p/locations/global/cachedContents/1 is expired"))).toBe(true);
  });

  it("ignores unrelated errors", () => {
    expect(isCacheMissError(new Error("429 resource exhausted"))).toBe(false);
  });
});

describe("GeminiLlm fallback model", () => {
  const withFallback = { fallbackModel: "gemini-backup" };
  const text = (chunks: LlmChunk[]) => chunks.map((c) => c.text).join("");

  it("answers with the fallback model when the main one fails before answering", async () => {
    const seen: Array<{ from: string; to: string; reason: string }> = [];
    const { llm, generateCalls } = makeLlm({
      ...withFallback,
      generateScript: [new Error("503 unavailable")],
      onFallback: (i) => seen.push(i),
    });
    const chunks = await collect(llm.stream(cacheable()));
    expect(text(chunks)).toBe("TH: สวัสดี");
    expect(generateCalls.map((c) => c.model)).toEqual(["gemini-test", "gemini-backup"]);
    expect(seen).toEqual([{ from: "gemini-test", to: "gemini-backup", reason: "503 unavailable" }]);
  });

  it("sends the plain prompt to the fallback, so a failure never waits for a second cache to be built", async () => {
    const { llm, createCalls, generateCalls } = makeLlm({ ...withFallback, generateScript: [new Error("503")] });
    await collect(llm.stream(cacheable()));
    expect(createCalls.map((c) => c.model)).toEqual(["gemini-test"]);
    expect(generateCalls[1].config.systemInstruction).toBe(PLAIN);
    expect(generateCalls[1].config.cachedContent).toBeUndefined();
  });

  it("gives up on a main model that has not started answering in time", async () => {
    const { llm, generateCalls } = makeLlm({ ...withFallback, firstChunkTimeoutMs: 20, generateScript: ["hang"] });
    const chunks = await collect(llm.stream(cacheable()));
    expect(text(chunks)).toBe("TH: สวัสดี");
    expect(generateCalls.map((c) => c.model)).toEqual(["gemini-test", "gemini-backup"]);
  });

  it("does not cut off an answer that started in time but takes longer to finish", async () => {
    const { llm, generateCalls } = makeLlm({ ...withFallback, firstChunkTimeoutMs: 30, generateScript: ["slow"] });
    const chunks = await collect(llm.stream(cacheable()));
    expect(text(chunks)).toBe("TH: สวัสดี");
    expect(generateCalls).toHaveLength(1);
  });

  it("does not switch models once the answer has begun, since the subtitle would restart mid-sentence", async () => {
    const { llm, generateCalls } = makeLlm({ ...withFallback, generateScript: ["midfail"] });
    await expect(collect(llm.stream(cacheable()))).rejects.toThrow("stream broke");
    expect(generateCalls).toHaveLength(1);
  });

  it("does not retry a request the model rejected as invalid", async () => {
    const bad = Object.assign(new Error("400 bad request"), { status: 400 });
    const { llm, generateCalls } = makeLlm({ ...withFallback, generateScript: [bad] });
    await expect(collect(llm.stream(cacheable()))).rejects.toThrow("400");
    expect(generateCalls).toHaveLength(1);
  });

  it("does switch when the main model no longer exists", async () => {
    const gone = Object.assign(new Error("404 model not found"), { status: 404 });
    const { llm, generateCalls } = makeLlm({ ...withFallback, generateScript: [gone] });
    expect(text(await collect(llm.stream(cacheable())))).toBe("TH: สวัสดี");
    expect(generateCalls).toHaveLength(2);
  });

  it("does not switch when the caller itself gave up", async () => {
    const { llm, generateCalls } = makeLlm({ ...withFallback, firstChunkTimeoutMs: 5000, generateScript: ["hang"] });
    const ctrl = new AbortController();
    const run = collect(llm.stream(cacheable(), ctrl.signal));
    setTimeout(() => ctrl.abort(new Error("client left")), 10);
    await expect(run).rejects.toThrow("client left");
    expect(generateCalls).toHaveLength(1);
  });

  it("reports the fallback's own error when both models fail", async () => {
    const { llm, generateCalls } = makeLlm({
      ...withFallback,
      generateScript: [new Error("503 main"), new Error("429 backup")],
    });
    await expect(collect(llm.stream(cacheable()))).rejects.toThrow("429 backup");
    expect(generateCalls).toHaveLength(2);
  });

  it("keeps the old behaviour when no fallback is configured", async () => {
    const { llm, generateCalls } = makeLlm({ generateScript: [new Error("503 unavailable")] });
    await expect(collect(llm.stream(cacheable()))).rejects.toThrow("503");
    expect(generateCalls).toHaveLength(1);
  });

  it("still recovers from a vanished cache on the main model before considering the fallback", async () => {
    const { llm, generateCalls } = makeLlm({
      ...withFallback,
      generateScript: [new Error("CachedContent not found (or permission denied)")],
    });
    await collect(llm.stream(cacheable()));
    expect(generateCalls.map((c) => c.model)).toEqual(["gemini-test", "gemini-test"]);
  });
});

describe("GeminiLlm background cache refresh", () => {
  it("renews the cache before it expires without making any request wait, and reports the write", async () => {
    let t = 1_000_000;
    const written: number[] = [];
    const f = fakeAi();
    const llm = new GeminiLlm(
      {
        model: "gemini-test",
        auth: { kind: "apiKey", apiKey: "x" },
        mediaResolution: "medium",
        cache: { enabled: true, ttlSeconds: 1800 },
        onCacheWrite: (tokens) => written.push(tokens),
      },
      { ai: f.ai, now: () => t },
    );

    await collect(llm.stream(cacheable())); // builds cachedContents/1
    t += 1_700_000; // 100s left: inside the refresh window

    await collect(llm.stream(cacheable()));
    await llm.settle();
    expect(f.generateCalls[1].config.cachedContent).toBe("cachedContents/1"); // served by the old one
    expect(f.createCalls).toHaveLength(2); // the replacement was built meanwhile
    expect(written).toEqual([4675]); // and its cost reported for the spend counter

    await collect(llm.stream(cacheable()));
    expect(f.generateCalls[2].config.cachedContent).toBe("cachedContents/2");
    expect(f.createCalls).toHaveLength(2);
  });
});

describe("GeminiLlm.warm", () => {
  it("builds the cache ahead of time so the next request does not pay for it", async () => {
    const { llm, createCalls, generateCalls } = makeLlm({ cachedTokens: 4600 });
    expect(await llm.warm!(cacheable())).toEqual({ cached: true, writeTokens: 4675 });
    expect(generateCalls).toHaveLength(0); // no paid generation just to warm up
    const chunks = await collect(llm.stream(cacheable()));
    expect(createCalls).toHaveLength(1);
    expect(chunks[0]!.usage?.cacheWriteTokens).toBeUndefined();
  });

  it("writes nothing the second time", async () => {
    const { llm, createCalls } = makeLlm();
    await llm.warm!(cacheable());
    const again = await llm.warm!(cacheable());
    expect(again.cached).toBe(true);
    expect(again.writeTokens).toBeUndefined();
    expect(createCalls).toHaveLength(1);
  });

  it("says cached:false when caching is off, fails, or the request is not cacheable", async () => {
    const off = makeLlm({ cache: { enabled: false, ttlSeconds: 1800 } });
    expect((await off.llm.warm!(cacheable())).cached).toBe(false);

    const failing = makeLlm({ createScript: [new Error("503 unavailable")] });
    expect((await failing.llm.warm!(cacheable())).cached).toBe(false);

    const plain = makeLlm();
    expect((await plain.llm.warm!({ systemInstruction: "SYS", userPrompt: "x" })).cached).toBe(false);
    expect(plain.createCalls).toHaveLength(0);
  });
});

describe("GeminiLlm prompt caching", () => {
  it("does not touch the cache for requests that are not cacheable", async () => {
    const { llm, createCalls, generateCalls } = makeLlm();
    await collect(llm.stream({ systemInstruction: "SYS", userPrompt: "x" }));
    expect(createCalls).toHaveLength(0);
    expect(generateCalls[0].config.systemInstruction).toBe("SYS");
    expect(generateCalls[0].config.cachedContent).toBeUndefined();
  });

  it("creates a cache from the full prompt and answers from it", async () => {
    const { llm, createCalls, generateCalls } = makeLlm({ cachedTokens: 4600 });
    const chunks = await collect(llm.stream(cacheable()));
    expect(createCalls).toHaveLength(1);
    expect(createCalls[0].model).toBe("gemini-test");
    expect(createCalls[0].config.systemInstruction).toBe(FULL);
    expect(createCalls[0].config.ttl).toBe("1800s");
    expect(generateCalls[0].config.cachedContent).toBe("cachedContents/1");
    expect(generateCalls[0].config.systemInstruction).toBeUndefined();
    expect(chunks[0]!.text).toBe("TH: สวัสดี");
  });

  it("reports cached tokens, and the one-off write cost only on the call that created the cache", async () => {
    const { llm } = makeLlm({ cachedTokens: 4600 });
    const first = await collect(llm.stream(cacheable()));
    expect(first[0]!.usage).toEqual({ inputTokens: 5000, outputTokens: 20, cachedTokens: 4600, cacheWriteTokens: 4675 });
    const second = await collect(llm.stream(cacheable()));
    expect(second[0]!.usage).toEqual({ inputTokens: 5000, outputTokens: 20, cachedTokens: 4600 });
  });

  it("reuses the cache for later requests", async () => {
    const { llm, createCalls } = makeLlm();
    await collect(llm.stream(cacheable()));
    await collect(llm.stream(cacheable()));
    expect(createCalls).toHaveLength(1);
  });

  it("falls back to the plain prompt when the cache cannot be created", async () => {
    const { llm, generateCalls } = makeLlm({ createScript: [new Error("503 unavailable")] });
    const chunks = await collect(llm.stream(cacheable()));
    expect(chunks[0]!.text).toBe("TH: สวัสดี");
    expect(generateCalls[0].config.systemInstruction).toBe(PLAIN);
    expect(generateCalls[0].config.cachedContent).toBeUndefined();
  });

  it("does not retry caching when the prompt is below the provider's minimum", async () => {
    const { llm, createCalls } = makeLlm({
      createScript: [new Error("The minimum token count to start explicit caching is 4096.")],
    });
    await collect(llm.stream(cacheable()));
    await collect(llm.stream(cacheable()));
    expect(createCalls).toHaveLength(1);
  });

  it("retries once without the cache when the cache vanished mid-flight", async () => {
    const { llm, createCalls, generateCalls } = makeLlm({
      generateScript: [new Error("CachedContent not found (or permission denied)")],
    });
    const chunks = await collect(llm.stream(cacheable()));
    expect(chunks[0]!.text).toBe("TH: สวัสดี");
    expect(generateCalls).toHaveLength(2);
    expect(generateCalls[0].config.cachedContent).toBe("cachedContents/1");
    expect(generateCalls[1].config.cachedContent).toBeUndefined();
    expect(generateCalls[1].config.systemInstruction).toBe(PLAIN);
    // and the next request builds a fresh cache instead of reusing the dead one
    await collect(llm.stream(cacheable()));
    expect(createCalls).toHaveLength(2);
  });

  it("does not hide ordinary model errors", async () => {
    const { llm, generateCalls } = makeLlm({ generateScript: [new Error("429 resource exhausted")] });
    await expect(collect(llm.stream(cacheable()))).rejects.toThrow("429");
    expect(generateCalls).toHaveLength(1);
  });

  it("uses the plain prompt, and never the cache, when caching is switched off", async () => {
    const { llm, createCalls, generateCalls } = makeLlm({ cache: { enabled: false, ttlSeconds: 1800 } });
    await collect(llm.stream(cacheable()));
    expect(createCalls).toHaveLength(0);
    expect(generateCalls[0].config.systemInstruction).toBe(PLAIN);
  });

  it("uses the main prompt when a cacheable request has no fallback", async () => {
    const { llm, generateCalls } = makeLlm({ cache: { enabled: false, ttlSeconds: 1800 } });
    await collect(llm.stream(cacheable({ fallbackSystemInstruction: undefined })));
    expect(generateCalls[0].config.systemInstruction).toBe(FULL);
  });

  it("sends the image and prompt after the cached part", async () => {
    const { llm, generateCalls } = makeLlm();
    await collect(llm.stream(cacheable({ image: { mimeType: "image/jpeg", dataBase64: "AAAA" } })));
    const parts = generateCalls[0].contents[0].parts;
    expect(parts[0]).toEqual({ inlineData: { mimeType: "image/jpeg", data: "AAAA" } });
    expect(parts[1]).toEqual({ text: "translate" });
  });
});
