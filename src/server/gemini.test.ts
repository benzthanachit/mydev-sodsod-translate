import { describe, it, expect } from "vitest";
import { MediaResolution, ThinkingLevel } from "@google/genai";
import {
  buildContents,
  mediaResolutionFor,
  realtimeHttpOptions,
  requestSettings,
  thinkingConfigFor,
  usageFrom,
} from "./gemini";

describe("requestSettings", () => {
  const defaults = { maxOutputTokens: 600, mediaResolution: "medium" as const };

  it("uses the client defaults when the request has no overrides", () => {
    expect(requestSettings({ systemInstruction: "", userPrompt: "" }, defaults)).toEqual(defaults);
  });

  it("lets a request override both", () => {
    const r = requestSettings(
      { systemInstruction: "", userPrompt: "", maxOutputTokens: 1500, mediaResolution: "high" },
      defaults,
    );
    expect(r).toEqual({ maxOutputTokens: 1500, mediaResolution: "high" });
  });

  it("can override just one", () => {
    const r = requestSettings({ systemInstruction: "", userPrompt: "", mediaResolution: "low" }, defaults);
    expect(r).toEqual({ maxOutputTokens: 600, mediaResolution: "low" });
  });
});

describe("realtimeHttpOptions", () => {
  it("fails fast instead of the SDK default of 5 retries with up to 60s backoff", () => {
    const o = realtimeHttpOptions();
    expect(o.retryOptions?.attempts).toBeLessThanOrEqual(2);
    expect(o.retryOptions?.maxDelay).toBeLessThanOrEqual(1);
    expect(o.timeout).toBeLessThanOrEqual(10_000);
    expect(o.timeout).toBeGreaterThan(0);
  });

  it("still retries rate limits and transient server errors once", () => {
    const o = realtimeHttpOptions();
    expect(o.retryOptions?.attempts).toBe(2);
    expect(o.retryOptions?.httpStatusCodes).toEqual(expect.arrayContaining([429, 503]));
  });
});

describe("thinkingConfigFor", () => {
  it("disables thinking by budget on Gemini 2.5 models", () => {
    expect(thinkingConfigFor("gemini-2.5-flash-lite")).toEqual({ thinkingBudget: 0 });
    expect(thinkingConfigFor("gemini-2.5-flash")).toEqual({ thinkingBudget: 0 });
  });

  it("uses the minimal thinking level on newer models", () => {
    expect(thinkingConfigFor("gemini-3.1-flash-lite")).toEqual({ thinkingLevel: ThinkingLevel.MINIMAL });
    expect(thinkingConfigFor("gemini-3.5-flash-lite")).toEqual({ thinkingLevel: ThinkingLevel.MINIMAL });
  });

  it("copes with a publisher/model path", () => {
    expect(thinkingConfigFor("publishers/google/models/gemini-2.5-flash-lite")).toEqual({ thinkingBudget: 0 });
  });
});

describe("mediaResolutionFor", () => {
  it("maps names to SDK enum values", () => {
    expect(mediaResolutionFor("low")).toBe(MediaResolution.MEDIA_RESOLUTION_LOW);
    expect(mediaResolutionFor("medium")).toBe(MediaResolution.MEDIA_RESOLUTION_MEDIUM);
    expect(mediaResolutionFor("high")).toBe(MediaResolution.MEDIA_RESOLUTION_HIGH);
  });
});

describe("usageFrom", () => {
  it("counts thinking tokens as output because they are billed as output", () => {
    expect(usageFrom({ promptTokenCount: 100, candidatesTokenCount: 20, thoughtsTokenCount: 5 })).toEqual({
      inputTokens: 100,
      outputTokens: 25,
    });
  });

  it("reports how many prompt tokens came from the cache", () => {
    expect(usageFrom({ promptTokenCount: 5000, candidatesTokenCount: 80, cachedContentTokenCount: 4600 })).toEqual({
      inputTokens: 5000,
      outputTokens: 80,
      cachedTokens: 4600,
    });
  });

  it("treats missing counts as zero", () => {
    expect(usageFrom({ promptTokenCount: 10 })).toEqual({ inputTokens: 10, outputTokens: 0 });
  });

  it("returns undefined when there is no metadata", () => {
    expect(usageFrom(undefined)).toBeUndefined();
  });
});

describe("buildContents", () => {
  it("sends the image first, then the text, as a single user turn", () => {
    const contents = buildContents({
      systemInstruction: "sys",
      userPrompt: "translate",
      image: { mimeType: "image/jpeg", dataBase64: "AAAA" },
    });
    expect(contents).toHaveLength(1);
    expect(contents[0]!.role).toBe("user");
    const parts = contents[0]!.parts!;
    expect(parts[0]).toEqual({ inlineData: { mimeType: "image/jpeg", data: "AAAA" } });
    expect(parts[1]).toEqual({ text: "translate" });
  });

  it("sends only text when there is no image", () => {
    const parts = buildContents({ systemInstruction: "s", userPrompt: "hello" })[0]!.parts!;
    expect(parts).toEqual([{ text: "hello" }]);
  });
});
