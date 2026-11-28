import { describe, it, expect } from "vitest";
import { loadConfig } from "./config";

describe("loadConfig", () => {
  it("has sensible defaults", () => {
    const c = loadConfig({});
    expect(c.port).toBe(8080);
    expect(c.nameStyle).toBe("thai");
    expect(c.geminiModel.length).toBeGreaterThan(0);
    expect(c.dailyBudgetUsd).toBeGreaterThan(0);
    expect(c.minIntervalMs).toBeGreaterThanOrEqual(0);
    expect(c.maxTurns).toBeGreaterThan(0);
    expect(c.utcOffsetMinutes).toBe(420);
    expect(c.appSecret).toBeUndefined();
  });

  it("reads overrides from the environment", () => {
    const c = loadConfig({
      PORT: "3000",
      APP_SECRET: "s3cret",
      GEMINI_MODEL: "my-model",
      DAILY_BUDGET_USD: "2.5",
      MIN_INTERVAL_MS: "500",
      MAX_TURNS: "12",
      NAME_STYLE: "english",
      PRICE_INPUT_PER_M: "0.1",
      PRICE_OUTPUT_PER_M: "0.4",
    });
    expect(c.port).toBe(3000);
    expect(c.appSecret).toBe("s3cret");
    expect(c.geminiModel).toBe("my-model");
    expect(c.dailyBudgetUsd).toBe(2.5);
    expect(c.minIntervalMs).toBe(500);
    expect(c.maxTurns).toBe(12);
    expect(c.nameStyle).toBe("english");
    expect(c.pricing).toEqual({ inputPerMillion: 0.1, outputPerMillion: 0.4, cachedInputPerMillion: 0.03 });
  });

  it("prices cached input at 10% of normal by default and lets it be overridden", () => {
    expect(loadConfig({}).pricing.cachedInputPerMillion).toBe(0.03);
    expect(loadConfig({ PRICE_CACHED_INPUT_PER_M: "0.05" }).pricing.cachedInputPerMillion).toBe(0.05);
  });

  it("enables prompt caching by default with a 30 minute lifetime", () => {
    expect(loadConfig({}).cache).toEqual({ enabled: true, ttlSeconds: 1800 });
  });

  it("can switch prompt caching off and set its lifetime", () => {
    expect(loadConfig({ CACHE_ENABLED: "0" }).cache.enabled).toBe(false);
    expect(loadConfig({ CACHE_ENABLED: "false" }).cache.enabled).toBe(false);
    expect(loadConfig({ CACHE_ENABLED: "1" }).cache.enabled).toBe(true);
    expect(loadConfig({ CACHE_TTL_SECONDS: "600" }).cache.ttlSeconds).toBe(600);
  });

  it("rejects an invalid cache lifetime", () => {
    expect(() => loadConfig({ CACHE_TTL_SECONDS: "10" })).toThrow(/CACHE_TTL_SECONDS/);
  });

  it("uses Vertex AI (no key) unless GEMINI_API_KEY is set", () => {
    expect(loadConfig({ GOOGLE_CLOUD_PROJECT: "p" }).auth).toEqual({
      kind: "vertex",
      project: "p",
      location: "global",
    });
    expect(loadConfig({ GEMINI_API_KEY: "k" }).auth).toEqual({ kind: "apiKey", apiKey: "k" });
  });

  it("honours GOOGLE_CLOUD_LOCATION for Vertex", () => {
    const c = loadConfig({ GOOGLE_CLOUD_PROJECT: "p", GOOGLE_CLOUD_LOCATION: "asia-southeast1" });
    expect(c.auth).toEqual({ kind: "vertex", project: "p", location: "asia-southeast1" });
  });

  it("rejects an invalid name style", () => {
    expect(() => loadConfig({ NAME_STYLE: "klingon" })).toThrow(/NAME_STYLE/);
  });

  it("rejects non-numeric numbers with the variable name in the message", () => {
    expect(() => loadConfig({ DAILY_BUDGET_USD: "lots" })).toThrow(/DAILY_BUDGET_USD/);
    expect(() => loadConfig({ PORT: "-1" })).toThrow(/PORT/);
  });

  it("defaults to medium media resolution and accepts overrides", () => {
    expect(loadConfig({}).mediaResolution).toBe("medium");
    expect(loadConfig({ MEDIA_RESOLUTION: "high" }).mediaResolution).toBe("high");
  });

  it("rejects an invalid media resolution", () => {
    expect(() => loadConfig({ MEDIA_RESOLUTION: "ultra" })).toThrow(/MEDIA_RESOLUTION/);
  });

  it("answers with gemini-3.1-flash-lite and falls back to gemini-3.5-flash-lite by default", () => {
    const c = loadConfig({});
    expect(c.geminiModel).toBe("gemini-3.1-flash-lite");
    expect(c.fallbackModel).toBe("gemini-3.5-flash-lite");
    expect(c.firstChunkTimeoutMs).toBe(5000);
  });

  it("lets the fallback be changed or switched off", () => {
    expect(loadConfig({ GEMINI_FALLBACK_MODEL: "gemini-3.5-flash" }).fallbackModel).toBe("gemini-3.5-flash");
    expect(loadConfig({ GEMINI_FALLBACK_MODEL: "off" }).fallbackModel).toBeUndefined();
    expect(loadConfig({ GEMINI_FALLBACK_MODEL: "none" }).fallbackModel).toBeUndefined();
  });

  it("has no fallback when it would be the same model as the main one", () => {
    expect(loadConfig({ GEMINI_MODEL: "gemini-3.5-flash-lite" }).fallbackModel).toBeUndefined();
  });

  it("reads and validates the first-answer deadline", () => {
    expect(loadConfig({ FIRST_CHUNK_TIMEOUT_MS: "3000" }).firstChunkTimeoutMs).toBe(3000);
    expect(() => loadConfig({ FIRST_CHUNK_TIMEOUT_MS: "10" })).toThrow(/FIRST_CHUNK_TIMEOUT_MS/);
  });

  it("has no invited people unless INVITES says so", () => {
    expect(loadConfig({}).invites).toEqual([]);
    const c = loadConfig({ INVITES: JSON.stringify([{ name: "Mon", code: "abcdefghijkl1234", dailyBudgetUsd: 0.3 }]) });
    expect(c.invites).toEqual([{ id: "mon", name: "Mon", code: "abcdefghijkl1234", dailyBudgetUsd: 0.3, byo: false }]);
  });

  it("refuses to start with a broken INVITES, rather than guess who may get in", () => {
    expect(() => loadConfig({ INVITES: "[{" })).toThrow(/INVITES/);
    expect(() => loadConfig({ INVITES: JSON.stringify([{ name: "x", code: "short" }]) })).toThrow(/code/);
  });

  it("does not let an invite reuse the owner's secret", () => {
    const invites = JSON.stringify([{ name: "x", code: "abcdefghijkl1234" }]);
    expect(() => loadConfig({ APP_SECRET: "abcdefghijkl1234", INVITES: invites })).toThrow(/APP_SECRET/);
  });

  it("keeps spending in memory unless told to use Firestore", () => {
    expect(loadConfig({}).spendStore).toBe("memory");
    expect(loadConfig({ SPEND_STORE: "firestore" }).spendStore).toBe("firestore");
    expect(() => loadConfig({ SPEND_STORE: "redis" })).toThrow(/SPEND_STORE/);
  });

  it("has no OCR agent unless tokens are set, and refuses a half-set pair rather than guess", () => {
    expect(loadConfig({}).agent).toBeUndefined();
    expect(() => loadConfig({ AGENT_TOKEN: "a".repeat(20) })).toThrow(/OCR_TOKEN/);
    expect(loadConfig({ AGENT_TOKEN: "a".repeat(20), OCR_TOKEN: "b".repeat(20) }).agent).toEqual({ token: "a".repeat(20), ocrToken: "b".repeat(20) });
  });

  it("refuses weak agent tokens, or the same one for both jobs", () => {
    expect(() => loadConfig({ AGENT_TOKEN: "short", OCR_TOKEN: "b".repeat(20) })).toThrow(/AGENT_TOKEN/);
    expect(() => loadConfig({ AGENT_TOKEN: "a".repeat(20), OCR_TOKEN: "short" })).toThrow(/OCR_TOKEN/);
    expect(() => loadConfig({ AGENT_TOKEN: "a".repeat(20), OCR_TOKEN: "a".repeat(20) })).toThrow(/different/);
  });

  it("treats an empty APP_SECRET as unset", () => {
    expect(loadConfig({ APP_SECRET: "" }).appSecret).toBeUndefined();
  });
});
