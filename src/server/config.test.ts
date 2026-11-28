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
    expect(c.pricing).toEqual({ inputPerMillion: 0.1, outputPerMillion: 0.4 });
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

  it("treats an empty APP_SECRET as unset", () => {
    expect(loadConfig({ APP_SECRET: "" }).appSecret).toBeUndefined();
  });
});
