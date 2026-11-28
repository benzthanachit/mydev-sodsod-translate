import { describe, it, expect } from "vitest";
import { buildSystemInstruction, buildSystemPrompts } from "./prompt";
import { buildCompactPrompt } from "./prompt-compact";
import type { GameProfile } from "./types";

const profile: GameProfile = {
  title: "Test Game",
  summary: "A test game.",
  rules: ["Keep numbers as digits."],
  glossary: [{ term: "Korok", thai: "โคร็อก" }],
  characters: [
    { name: "Impa", thaiName: "อิมปา", style: "elderly and formal" },
    { name: "Revali", thaiName: "เรวาลี", style: "arrogant" },
  ],
  examples: [
    { speaker: "Impa", en: "Sit down.", th: "นั่งก่อนเถิด" },
    { speaker: "Impa", en: "Rest well.", th: "พักผ่อนให้เต็มที่" },
    { speaker: "Impa", en: "A third line.", th: "บรรทัดที่สาม" },
    { speaker: "Revali", en: "Tch.", th: "ชิ" },
    { en: "Press A.", th: "กด A" },
  ],
};

describe("buildSystemInstruction with examples", () => {
  it("leaves examples out by default", () => {
    const s = buildSystemInstruction(profile, { nameStyle: "thai" });
    expect(s).not.toContain("Examples of the expected voice");
    expect(s).not.toContain("นั่งก่อนเถิด");
  });

  it("adds speaker-labelled and unlabelled examples when asked", () => {
    const s = buildSystemInstruction(profile, { nameStyle: "thai", withExamples: true });
    expect(s).toContain("Examples of the expected voice");
    expect(s).toContain('- Impa: "Sit down." → นั่งก่อนเถิด');
    expect(s).toContain('- "Press A." → กด A');
  });

  it("puts the examples after the characters so the stable part stays a shared prefix", () => {
    const base = buildSystemInstruction(profile, { nameStyle: "thai" });
    const withEx = buildSystemInstruction(profile, { nameStyle: "thai", withExamples: true });
    expect(withEx.startsWith(base)).toBe(true);
  });

  it("skips examples in english name style (they use Thai-script names)", () => {
    const s = buildSystemInstruction(profile, { nameStyle: "english", withExamples: true });
    expect(s).not.toContain("Examples of the expected voice");
  });

  it("never adds dialogue examples to screen mode", () => {
    const s = buildSystemInstruction(profile, { nameStyle: "thai", mode: "screen", withExamples: true });
    expect(s).not.toContain("Examples of the expected voice");
  });
});

describe("buildSystemPrompts", () => {
  it("dialogue: a cacheable prompt with examples plus a smaller fallback without them", () => {
    const p = buildSystemPrompts(profile, { nameStyle: "thai", mode: "dialogue" });
    expect(p.cacheable).toBe(true);
    expect(p.system).toContain("Examples of the expected voice");
    expect(p.fallback).toBeDefined();
    expect(p.fallback).not.toContain("Examples of the expected voice");
    expect(p.fallback!.length).toBeLessThan(p.system.length);
  });

  it("the fallback is exactly the plain prompt used before examples existed", () => {
    const p = buildSystemPrompts(profile, { nameStyle: "thai", mode: "dialogue" });
    expect(p.fallback).toBe(buildSystemInstruction(profile, { nameStyle: "thai", mode: "dialogue" }));
  });

  it("screen mode and english names are not cacheable", () => {
    expect(buildSystemPrompts(profile, { nameStyle: "thai", mode: "screen" }).cacheable).toBe(false);
    expect(buildSystemPrompts(profile, { nameStyle: "english", mode: "dialogue" }).cacheable).toBe(false);
  });

  it("a profile without examples is not cacheable and has no fallback", () => {
    const p = buildSystemPrompts({ ...profile, examples: undefined }, { nameStyle: "thai", mode: "dialogue" });
    expect(p.cacheable).toBe(false);
    expect(p.fallback).toBeUndefined();
  });

  it("is deterministic so the cache key stays stable", () => {
    const a = buildSystemPrompts(profile, { nameStyle: "thai", mode: "dialogue" });
    const b = buildSystemPrompts(profile, { nameStyle: "thai", mode: "dialogue" });
    expect(a.system).toBe(b.system);
  });
});

describe("buildCompactPrompt with examples", () => {
  const input = { mode: "dialogue" as const, nameStyle: "thai" as const, text: "Hello.", history: [] };

  it("shows the speaker's own examples, at most two, for small on-device models", () => {
    const { system } = buildCompactPrompt(profile, { ...input, speaker: "Impa" });
    expect(system).toContain("นั่งก่อนเถิด");
    expect(system).toContain("พักผ่อนให้เต็มที่");
    expect(system).not.toContain("บรรทัดที่สาม");
    expect(system).not.toContain("ชิ");
  });

  it("has no examples for an unknown speaker or in screen mode", () => {
    expect(buildCompactPrompt(profile, input).system).not.toContain("นั่งก่อนเถิด");
    expect(buildCompactPrompt(profile, { ...input, speaker: "Impa", mode: "screen" }).system).not.toContain("นั่งก่อนเถิด");
  });
});
