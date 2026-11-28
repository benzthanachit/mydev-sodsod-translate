import { describe, it, expect } from "vitest";
import { MediaResolution, ThinkingLevel } from "@google/genai";
import { buildContents, mediaResolutionFor, thinkingConfigFor, usageFrom } from "./gemini";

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
