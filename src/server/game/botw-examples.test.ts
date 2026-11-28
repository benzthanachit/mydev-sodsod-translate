import { describe, it, expect } from "vitest";
import { botw } from "./botw";
import { EVAL_CASES } from "../eval/cases";
import { checkOutput } from "../eval/check";
import { buildSystemPrompts } from "../prompt";

const examples = botw.examples ?? [];

describe("BOTW style examples", () => {
  it("has plenty of examples (they also make the cached prompt big enough to cache)", () => {
    expect(examples.length).toBeGreaterThanOrEqual(45);
  });

  it("keeps the cacheable dialogue prompt above Vertex's 4096-token cache minimum", () => {
    // Measured on 2026-11-28 with countTokens: 14,636 chars = 4,675 tokens (about 3.1 chars/token).
    // 13,500 chars (~4,300 tokens) is an early warning before anyone trims it below the limit.
    expect(buildSystemPrompts(botw, { nameStyle: "thai", mode: "dialogue" }).system.length).toBeGreaterThanOrEqual(13_500);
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
