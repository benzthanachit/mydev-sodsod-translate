import { describe, it, expect } from "vitest";
import { DEFAULT_PREFS, FONT_SCALE_MAX, FONT_SCALE_MIN, parsePrefs, serializePrefs } from "./prefs";

describe("parsePrefs", () => {
  it("uses the defaults when nothing is saved", () => {
    expect(parsePrefs(null)).toEqual(DEFAULT_PREFS);
    expect(parsePrefs("")).toEqual(DEFAULT_PREFS);
  });

  it("round-trips what it saves", () => {
    const p = { view: "none", fontScale: 1.6, contrast: "high", showEnglish: false, haptics: false, cameraQuality: "saver", idleStopMin: 30, macOcr: false } as const;
    expect(parsePrefs(serializePrefs(p))).toEqual(p);
  });

  it("falls back to the default for anything invalid, field by field", () => {
    const p = parsePrefs(JSON.stringify({ view: "sideways", fontScale: "big", contrast: "high", showEnglish: 1, haptics: false }));
    expect(p.view).toBe(DEFAULT_PREFS.view);
    expect(p.fontScale).toBe(DEFAULT_PREFS.fontScale);
    expect(p.contrast).toBe("high");
    expect(p.showEnglish).toBe(DEFAULT_PREFS.showEnglish);
    expect(p.haptics).toBe(false);
  });

  it("keeps the font size within a readable range", () => {
    expect(parsePrefs(JSON.stringify({ fontScale: 99 })).fontScale).toBe(FONT_SCALE_MAX);
    expect(parsePrefs(JSON.stringify({ fontScale: 0.01 })).fontScale).toBe(FONT_SCALE_MIN);
  });

  it("defaults to a cooler camera setting and stops the camera after 15 idle minutes", () => {
    expect(DEFAULT_PREFS.cameraQuality).toBe("balanced");
    expect(DEFAULT_PREFS.idleStopMin).toBe(15);
  });

  it("uses the Mac's OCR by default, when there is one", () => {
    expect(DEFAULT_PREFS.macOcr).toBe(true);
    expect(parsePrefs(JSON.stringify({ macOcr: "yes" })).macOcr).toBe(true);
    expect(parsePrefs(JSON.stringify({ macOcr: false })).macOcr).toBe(false);
  });

  it("only accepts the known camera presets and idle times", () => {
    const p = parsePrefs(JSON.stringify({ cameraQuality: "ultra", idleStopMin: 7 }));
    expect(p.cameraQuality).toBe("balanced");
    expect(p.idleStopMin).toBe(15);
    expect(parsePrefs(JSON.stringify({ idleStopMin: 0 })).idleStopMin).toBe(0);
  });

  it("survives garbage", () => {
    expect(parsePrefs("{not json")).toEqual(DEFAULT_PREFS);
    expect(parsePrefs("42")).toEqual(DEFAULT_PREFS);
    expect(parsePrefs("null")).toEqual(DEFAULT_PREFS);
  });
});
