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
  reference: {
    lore: "Link sleeps for a hundred years and wakes to a ruined kingdom.",
    names: [
      { term: "Dueling Peaks", thai: "ยอดเขาดวล" },
      { term: "Kilton", thai: "คิลตัน", note: "monster-part shop owner" },
    ],
  },
};

describe("buildSystemInstruction with reference notes", () => {
  it("leaves the reference out by default", () => {
    const s = buildSystemInstruction(profile, { nameStyle: "thai" });
    expect(s).not.toContain("Additional names");
    expect(s).not.toContain("ยอดเขาดวล");
  });

  it("adds the background and the extra names when asked", () => {
    const s = buildSystemInstruction(profile, { nameStyle: "thai", withReference: true });
    expect(s).toContain("Background");
    expect(s).toContain("Link sleeps for a hundred years");
    expect(s).toContain("Additional names");
    expect(s).toContain("- Dueling Peaks → ยอดเขาดวล");
    expect(s).toContain("- Kilton → คิลตัน (monster-part shop owner)");
  });

  it("does not put style examples in the main prompt (they made the Thai stilted)", () => {
    const s = buildSystemInstruction(profile, { nameStyle: "thai", withReference: true });
    expect(s).not.toContain("นั่งก่อนเถิด");
    expect(s).not.toContain("Examples of the expected voice");
  });

  it("appends after the plain prompt so the stable part stays a shared prefix", () => {
    const base = buildSystemInstruction(profile, { nameStyle: "thai" });
    const withRef = buildSystemInstruction(profile, { nameStyle: "thai", withReference: true });
    expect(withRef.startsWith(base)).toBe(true);
  });

  it("skips the reference in english name style (the names are Thai renderings)", () => {
    const s = buildSystemInstruction(profile, { nameStyle: "english", withReference: true });
    expect(s).not.toContain("Additional names");
  });

  it("never adds it to screen mode", () => {
    const s = buildSystemInstruction(profile, { nameStyle: "thai", mode: "screen", withReference: true });
    expect(s).not.toContain("Additional names");
  });
});

describe("buildSystemPrompts", () => {
  it("dialogue: a cacheable prompt with the reference plus a smaller fallback without it", () => {
    const p = buildSystemPrompts(profile, { nameStyle: "thai", mode: "dialogue" });
    expect(p.cacheable).toBe(true);
    expect(p.system).toContain("Additional names");
    expect(p.fallback).toBeDefined();
    expect(p.fallback).not.toContain("Additional names");
    expect(p.fallback!.length).toBeLessThan(p.system.length);
  });

  it("the fallback is exactly the plain prompt used before the reference existed", () => {
    const p = buildSystemPrompts(profile, { nameStyle: "thai", mode: "dialogue" });
    expect(p.fallback).toBe(buildSystemInstruction(profile, { nameStyle: "thai", mode: "dialogue" }));
  });

  it("screen mode and english names are not cacheable", () => {
    expect(buildSystemPrompts(profile, { nameStyle: "thai", mode: "screen" }).cacheable).toBe(false);
    expect(buildSystemPrompts(profile, { nameStyle: "english", mode: "dialogue" }).cacheable).toBe(false);
  });

  it("a profile without a reference is not cacheable and has no fallback (examples alone do not count)", () => {
    const p = buildSystemPrompts({ ...profile, reference: undefined }, { nameStyle: "thai", mode: "dialogue" });
    expect(p.cacheable).toBe(false);
    expect(p.fallback).toBeUndefined();
  });

  it("is deterministic so the cache key stays stable", () => {
    const a = buildSystemPrompts(profile, { nameStyle: "thai", mode: "dialogue" });
    const b = buildSystemPrompts(profile, { nameStyle: "thai", mode: "dialogue" });
    expect(a.system).toBe(b.system);
  });
});

describe("buildCompactPrompt with examples (small on-device models only)", () => {
  const input = { mode: "dialogue" as const, nameStyle: "thai" as const, text: "Hello.", history: [] };

  it("shows the speaker's own examples, at most two", () => {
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
