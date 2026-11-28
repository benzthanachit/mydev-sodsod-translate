import { describe, it, expect } from "vitest";
import { EVAL_CASES } from "./cases";
import { botw } from "../game/botw";
import { selectGlossary } from "../prompt-compact";

describe("EVAL_CASES", () => {
  it("has a decent number of cases covering both modes", () => {
    expect(EVAL_CASES.length).toBeGreaterThanOrEqual(28);
    expect(EVAL_CASES.some((c) => c.mode === "dialogue")).toBe(true);
    expect(EVAL_CASES.some((c) => c.mode === "screen")).toBe(true);
  });

  it("has unique kebab-case ids and a label for every case", () => {
    const ids = EVAL_CASES.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const c of EVAL_CASES) {
      expect(c.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(c.label.trim()).not.toBe("");
    }
  });

  it("has non-empty, reasonably short source text", () => {
    for (const c of EVAL_CASES) {
      expect(c.source.trim(), c.id).not.toBe("");
      expect(c.source.length, c.id).toBeLessThanOrEqual(600);
    }
  });

  it("uses only speakers that exist in the game profile", () => {
    const names = new Set(botw.characters.map((c) => c.name));
    for (const c of EVAL_CASES) {
      if (c.speaker) expect(names.has(c.speaker), `${c.id}: unknown speaker ${c.speaker}`).toBe(true);
    }
  });

  it("covers every main character at least once", () => {
    const speakers = new Set(EVAL_CASES.map((c) => c.speaker));
    for (const n of ["Zelda", "Impa", "Purah", "Mipha", "Daruk", "Revali", "Urbosa", "Sidon", "Kass", "Beedle", "Hestu"]) {
      expect(speakers.has(n), `no case for ${n}`).toBe(true);
    }
  });

  it("screen cases have no speaker and several lines", () => {
    for (const c of EVAL_CASES.filter((c) => c.mode === "screen")) {
      expect(c.speaker, c.id).toBeUndefined();
      expect(c.source.split("\n").filter(Boolean).length, c.id).toBeGreaterThanOrEqual(2);
    }
  });

  it("has well-formed history on continuation cases, and at least one", () => {
    const withHistory = EVAL_CASES.filter((c) => c.history && c.history.length > 0);
    expect(withHistory.length).toBeGreaterThanOrEqual(2);
    for (const c of withHistory) {
      for (const t of c.history!) {
        expect(t.en.trim(), c.id).not.toBe("");
        expect(t.th.trim(), c.id).not.toBe("");
      }
    }
  });

  it("exercises the glossary in many cases", () => {
    const n = EVAL_CASES.filter((c) => selectGlossary(botw.glossary, c.source).length > 0).length;
    expect(n).toBeGreaterThanOrEqual(15);
  });

  it("includes a button-prompt case without a speaker", () => {
    expect(EVAL_CASES.some((c) => c.mode === "dialogue" && !c.speaker && /\bPress A\b/.test(c.source))).toBe(true);
  });
});
