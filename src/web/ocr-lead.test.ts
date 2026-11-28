import { describe, it, expect } from "vitest";
import { Ema, ocrLeadStableMs } from "./ocr-lead";

describe("ocrLeadStableMs", () => {
  it("starts reading earlier by about as long as the reading takes, so the reading itself counts as part of the wait", () => {
    expect(ocrLeadStableMs(600, 250)).toBe(350);
  });

  it("never reads before the picture has been still for a short minimum", () => {
    expect(ocrLeadStableMs(400, 380)).toBe(120);
    expect(ocrLeadStableMs(200, 900)).toBe(120);
  });

  it("changes nothing when there is no measurement yet", () => {
    expect(ocrLeadStableMs(400, undefined)).toBe(400);
  });

  it("never asks for a longer wait than the one chosen", () => {
    expect(ocrLeadStableMs(100, 10)).toBeLessThanOrEqual(100);
  });
});

describe("Ema", () => {
  it("starts at the first value", () => {
    const e = new Ema(0.3);
    expect(e.value).toBeUndefined();
    e.push(200);
    expect(e.value).toBe(200);
  });

  it("moves part of the way towards each new value", () => {
    const e = new Ema(0.5);
    e.push(200);
    e.push(400);
    expect(e.value).toBe(300);
  });

  it("ignores values that are not numbers", () => {
    const e = new Ema(0.5);
    e.push(200);
    e.push(Number.NaN);
    expect(e.value).toBe(200);
  });
});
