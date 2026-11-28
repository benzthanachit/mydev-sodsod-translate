import { describe, it, expect } from "vitest";
import { DEFAULT_ROI, cropRect, fitWidth, isUsableRoi, normalizeRect, parseRoi } from "./roi";

describe("normalizeRect", () => {
  it("builds a rect from two corners in any order", () => {
    const r = normalizeRect({ x: 0.8, y: 0.9 }, { x: 0.2, y: 0.5 });
    expect(r.x).toBeCloseTo(0.2, 10);
    expect(r.y).toBeCloseTo(0.5, 10);
    expect(r.w).toBeCloseTo(0.6, 10);
    expect(r.h).toBeCloseTo(0.4, 10);
  });

  it("clamps points into the 0..1 range", () => {
    const r = normalizeRect({ x: -0.5, y: -1 }, { x: 2, y: 3 });
    expect(r).toEqual({ x: 0, y: 0, w: 1, h: 1 });
  });
});

describe("isUsableRoi", () => {
  it("rejects tiny accidental taps", () => {
    expect(isUsableRoi({ x: 0.5, y: 0.5, w: 0.005, h: 0.005 })).toBe(false);
  });
  it("accepts a reasonable box", () => {
    expect(isUsableRoi({ x: 0.1, y: 0.6, w: 0.8, h: 0.3 })).toBe(true);
  });
});

describe("cropRect", () => {
  it("maps a normalized ROI to integer pixels", () => {
    expect(cropRect(1920, 1080, { x: 0.1, y: 0.5, w: 0.5, h: 0.25 })).toEqual({ sx: 192, sy: 540, sw: 960, sh: 270 });
  });

  it("never leaves the frame", () => {
    const r = cropRect(100, 100, { x: 0.9, y: 0.9, w: 0.5, h: 0.5 });
    expect(r.sx + r.sw).toBeLessThanOrEqual(100);
    expect(r.sy + r.sh).toBeLessThanOrEqual(100);
  });

  it("is at least 1px in each dimension", () => {
    const r = cropRect(100, 100, { x: 0.5, y: 0.5, w: 0, h: 0 });
    expect(r.sw).toBeGreaterThanOrEqual(1);
    expect(r.sh).toBeGreaterThanOrEqual(1);
  });
});

describe("fitWidth", () => {
  it("scales down keeping the aspect ratio", () => {
    expect(fitWidth(1600, 400, 800)).toEqual({ width: 800, height: 200 });
  });
  it("never upscales", () => {
    expect(fitWidth(400, 100, 800)).toEqual({ width: 400, height: 100 });
  });
});

describe("parseRoi", () => {
  it("round-trips a saved ROI", () => {
    const roi = { x: 0.2, y: 0.5, w: 0.4, h: 0.3 };
    expect(parseRoi(JSON.stringify(roi))).toEqual(roi);
  });

  it("falls back to the default for junk", () => {
    expect(parseRoi("nope")).toEqual(DEFAULT_ROI);
    expect(parseRoi(null)).toEqual(DEFAULT_ROI);
    expect(parseRoi(JSON.stringify({ x: "a" }))).toEqual(DEFAULT_ROI);
    expect(parseRoi(JSON.stringify({ x: 0.5, y: 0.5, w: 0.9, h: 0.9 }))).toEqual(DEFAULT_ROI); // out of bounds
  });
});
