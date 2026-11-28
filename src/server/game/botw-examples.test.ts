import { describe, it, expect } from "vitest";
import { botw } from "./botw";
import { EVAL_CASES } from "../eval/cases";
import { checkOutput } from "../eval/check";
import { buildSystemPrompts } from "../prompt";

const examples = botw.examples ?? [];
/**
 * Measured with Vertex countTokens on 2026-11-28: 13,225 chars = 4,383 tokens (3.02 chars/token).
 * 12,800 chars is about 4,240 tokens: a warning before the prompt drops under the 4,096 minimum.
 */
const MIN_CACHEABLE_CHARS = 12_800;

describe("BOTW style examples", () => {
  it("has plenty of examples (used in the compact prompt for small on-device models)", () => {
    expect(examples.length).toBeGreaterThanOrEqual(45);
  });

  it("never adds a name the English does not contain (models copy that habit)", () => {
    for (const e of examples) {
      if (e.th.includes("ลิงก์")) expect(e.en, `"${e.th}" adds Link`).toContain("Link");
    }
  });

  it("keeps the cacheable dialogue prompt above Vertex's 4096-token cache minimum", () => {
    // Early warning only: measure with countTokens (README) after changing the reference notes.
    // Chars per token vary with the Thai/English mix, so this is a loose lower bound.
    const s = buildSystemPrompts(botw, { nameStyle: "thai", mode: "dialogue" });
    expect(s.cacheable).toBe(true);
    expect(s.system.length).toBeGreaterThanOrEqual(MIN_CACHEABLE_CHARS);
  });

  it("only uses speakers that exist in the profile", () => {
    const names = new Set(botw.characters.map((c) => c.name));
    for (const e of examples) {
      if (e.speaker) expect(names.has(e.speaker), `unknown speaker ${e.speaker}`).toBe(true);
    }
  });

  it("gives every character at least two examples", () => {
    for (const c of botw.characters) {
      const n = examples.filter((e) => e.speaker === c.name).length;
      expect(n, `${c.name} has ${n} examples`).toBeGreaterThanOrEqual(2);
    }
  });

  it("includes examples without a speaker (tutorial text, shouts, continuation)", () => {
    expect(examples.filter((e) => !e.speaker).length).toBeGreaterThanOrEqual(4);
  });

  it("every example passes the same rule checker used for the model tests", () => {
    for (const e of examples) {
      const v = checkOutput(
        { id: "x", label: "x", mode: "dialogue", speaker: e.speaker, source: e.en },
        { th: e.th },
        botw,
      );
      expect(v, `"${e.en}" → ${v.map((x) => `${x.kind}: ${x.detail}`).join("; ")}`).toEqual([]);
    }
  });

  it("keeps multi-line examples (verse) as the same number of lines", () => {
    for (const e of examples.filter((x) => x.en.includes("\n"))) {
      expect(e.th.split("\n").length, e.en).toBe(e.en.split("\n").length);
    }
  });

  it("never reuses a test line, so the model tests stay honest", () => {
    const sources = EVAL_CASES.map((c) => c.source.toLowerCase());
    for (const e of examples) {
      expect(sources.includes(e.en.toLowerCase()), `example duplicates a test line: ${e.en}`).toBe(false);
    }
  });

  it("has no empty or duplicate examples", () => {
    const seen = new Set<string>();
    for (const e of examples) {
      expect(e.en.trim()).not.toBe("");
      expect(e.th.trim()).not.toBe("");
      expect(seen.has(e.en), `duplicate ${e.en}`).toBe(false);
      seen.add(e.en);
    }
  });
});

describe("BOTW reference notes (the cached part of the dialogue prompt)", () => {
  const ref = botw.reference;

  it("has background text and a long list of extra names", () => {
    expect(ref?.lore.length ?? 0).toBeGreaterThan(600);
    expect(ref?.names.length ?? 0).toBeGreaterThanOrEqual(100);
  });

  it("has well-formed names with Thai renderings", () => {
    for (const n of ref?.names ?? []) {
      expect(n.term.trim()).not.toBe("");
      expect(n.thai.trim()).not.toBe("");
    }
  });

  it("does not repeat a term, or restate a term from the main glossary", () => {
    const main = new Set(botw.glossary.map((e) => e.term.toLowerCase()));
    const seen = new Set<string>();
    for (const n of ref?.names ?? []) {
      const k = n.term.toLowerCase();
      expect(main.has(k), `${n.term} is already in the main glossary`).toBe(false);
      expect(seen.has(k), `duplicate ${n.term}`).toBe(false);
      seen.add(k);
    }
  });

  it("is plain information, not style demonstrations", () => {
    expect(ref?.lore ?? "").not.toMatch(/→/);
  });
});
