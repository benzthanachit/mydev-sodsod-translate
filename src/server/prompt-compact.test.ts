import { describe, it, expect } from "vitest";
import { buildCompactPrompt, selectCharacter, selectGlossary } from "./prompt-compact";
import { buildSystemInstruction } from "./prompt";
import type { GameProfile } from "./types";

const profile: GameProfile = {
  title: "Test Game",
  summary: "A test game.",
  rules: ["Keep button names unchanged.", "Keep numbers as digits."],
  glossary: [
    { term: "Sheikah", thai: "ชีคาห์" },
    { term: "Sheikah Slate", thai: "แผ่นศิลาชีคาห์" },
    { term: "Korok", thai: "โคร็อก" },
    { term: "Hyrule Castle", thai: "ปราสาทไฮรูล" },
    { term: "Durability", thai: "ความทนทาน" },
  ],
  characters: [
    { name: "Impa", thaiName: "อิมปา", style: "elderly and formal; uses ข้า and ท่าน" },
    { name: "Revali", thaiName: "เรวาลี", style: "arrogant and sarcastic" },
  ],
};

describe("selectGlossary", () => {
  const terms = (text: string) => selectGlossary(profile.glossary, text).map((e) => e.term);

  it("finds terms case-insensitively on word boundaries", () => {
    expect(terms("the sheikah slate hums softly")).toEqual(["Sheikah Slate"]);
  });

  it("tolerates plurals and possessives", () => {
    expect(terms("Koroks hide here")).toEqual(["Korok"]);
    expect(terms("the Korok's seed")).toEqual(["Korok"]);
  });

  it("does not match inside a longer word", () => {
    expect(terms("Koroking is not a word")).toEqual([]);
  });

  it("drops a short term that only appears inside a longer matched term", () => {
    expect(terms("Take the Sheikah Slate")).toEqual(["Sheikah Slate"]);
  });

  it("keeps the short term when it also appears on its own", () => {
    expect(terms("The Sheikah Slate and the Sheikah elders").sort()).toEqual(["Sheikah", "Sheikah Slate"]);
  });

  it("can match case-sensitively and without plural endings (used by the rule checker)", () => {
    const strict = (t: string) =>
      selectGlossary(profile.glossary, t, { caseSensitive: true, suffixes: false }).map((e) => e.term);
    expect(strict("the sheikah slate")).toEqual([]);
    expect(strict("the Sheikah Slate")).toEqual(["Sheikah Slate"]);
    expect(strict("Koroks")).toEqual([]);
  });

  it("returns nothing when nothing matches", () => {
    expect(terms("Hello there")).toEqual([]);
  });
});

describe("selectCharacter", () => {
  it("finds a speaker case-insensitively", () => {
    expect(selectCharacter(profile.characters, "impa")?.name).toBe("Impa");
  });

  it("returns undefined for an unknown or missing speaker", () => {
    expect(selectCharacter(profile.characters, "Bob")).toBeUndefined();
    expect(selectCharacter(profile.characters, undefined)).toBeUndefined();
  });
});

describe("buildCompactPrompt (dialogue)", () => {
  const input = {
    mode: "dialogue" as const,
    nameStyle: "thai" as const,
    text: "The Koroks guard the Sheikah Slate.",
    speaker: "Impa",
    history: [{ speaker: "Impa", en: "Welcome.", th: "ยินดีต้อนรับ" }],
  };
  const { system, user } = buildCompactPrompt(profile, input);

  it("names the game and asks for the Thai translation only", () => {
    expect(system).toContain("Test Game");
    expect(system.toLowerCase()).toContain("only the thai");
  });

  it("does not use the SPEAKER/EN/TH protocol", () => {
    expect(system).not.toContain("SPEAKER:");
    expect(system).not.toContain("NO_TEXT");
  });

  it("lists only the glossary terms found in the text", () => {
    expect(system).toContain("Korok → โคร็อก");
    expect(system).toContain("Sheikah Slate → แผ่นศิลาชีคาห์");
    expect(system).not.toContain("Durability");
    expect(system).not.toContain("Hyrule Castle");
  });

  it("includes only the speaker's style", () => {
    expect(system).toContain("elderly and formal");
    expect(system).not.toContain("arrogant and sarcastic");
  });

  it("keeps the game rules", () => {
    expect(system).toContain("Keep button names unchanged.");
  });

  it("is far shorter than the full system prompt", () => {
    const full = buildSystemInstruction(profile, { nameStyle: "thai" });
    expect(system.length).toBeLessThan(full.length);
  });

  it("puts speaker, recent lines and the text in the user prompt", () => {
    expect(user).toContain("Speaker: Impa");
    expect(user).toContain("Welcome.");
    expect(user).toContain("ยินดีต้อนรับ");
    expect(user).toContain("The Koroks guard the Sheikah Slate.");
  });

  it("omits the style block for an unknown speaker", () => {
    const p = buildCompactPrompt(profile, { ...input, speaker: undefined });
    expect(p.system).not.toContain("elderly and formal");
    expect(p.user).not.toContain("Speaker:");
  });

  it("drops Thai renderings in english name style", () => {
    const p = buildCompactPrompt(profile, { ...input, nameStyle: "english" });
    expect(p.system).not.toContain("โคร็อก");
    expect(p.system.toLowerCase()).toContain("latin");
  });
});

describe("buildCompactPrompt (screen)", () => {
  const { system, user } = buildCompactPrompt(profile, {
    mode: "screen",
    nameStyle: "thai",
    text: "Attack 52\nDurability 80",
    history: [{ en: "ignored", th: "ละเว้น" }],
  });

  it("asks for line-by-line output in the same order", () => {
    expect(system.toLowerCase()).toContain("line by line");
    expect(system.toLowerCase()).toContain("same order");
  });

  it("uses the glossary hits for stats", () => {
    expect(system).toContain("Durability → ความทนทาน");
  });

  it("never carries dialogue history or speaker style", () => {
    expect(user).not.toContain("ละเว้น");
    expect(system).not.toContain("elderly and formal");
  });

  it("includes the text to translate", () => {
    expect(user).toContain("Attack 52");
  });
});
