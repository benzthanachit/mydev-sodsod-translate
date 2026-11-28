import { describe, it, expect } from "vitest";
import { buildSystemInstruction, buildUserPrompt } from "./prompt";
import type { GameProfile } from "./types";

const profile: GameProfile = {
  title: "Test Game",
  summary: "A test game.",
  rules: ["Keep button names unchanged."],
  glossary: [{ term: "Durability", thai: "ความทนทาน" }],
  characters: [{ name: "Impa", thaiName: "อิมปา", style: "elderly and formal" }],
};

describe("buildSystemInstruction in screen mode (quests, item details, menus)", () => {
  const dialogue = buildSystemInstruction(profile, { nameStyle: "thai" });
  const screen = buildSystemInstruction(profile, { nameStyle: "thai", mode: "screen" });

  it("defaults to dialogue mode", () => {
    expect(buildSystemInstruction(profile, { nameStyle: "thai", mode: "dialogue" })).toBe(dialogue);
  });

  it("describes menu / quest / item text instead of spoken dialogue", () => {
    const s = screen.toLowerCase();
    expect(s).toContain("menu");
    expect(s).toContain("quest");
    expect(s).toContain("item");
  });

  it("asks for every line, in order, with the layout kept", () => {
    const s = screen.toLowerCase();
    expect(s).toContain("line by line");
    expect(s).toContain("same order");
  });

  it("has no speaker, so the protocol says SPEAKER: NONE", () => {
    expect(screen).toContain("SPEAKER: NONE");
  });

  it("keeps the same output protocol, NO_TEXT and glossary", () => {
    expect(screen).toContain("EN:");
    expect(screen).toContain("TH:");
    expect(screen).toContain("NO_TEXT");
    expect(screen).toContain("Durability → ความทนทาน");
  });

  it("keeps numbers and stat values untouched", () => {
    expect(screen.toLowerCase()).toContain("numbers");
  });

  it("is different from the dialogue prompt", () => {
    expect(screen).not.toBe(dialogue);
  });

  it("does not ask for character voices (it is not dialogue)", () => {
    expect(screen).not.toContain("Characters (voice and speech style)");
  });

  it("is deterministic so the prefix stays cache-friendly", () => {
    expect(buildSystemInstruction(profile, { nameStyle: "thai", mode: "screen" })).toBe(screen);
  });
});

describe("buildUserPrompt in screen mode", () => {
  it("asks to read all the text on the attached screen", () => {
    const p = buildUserPrompt({ history: [], mode: "screen" });
    expect(p.toLowerCase()).toContain("all");
    expect(p.toLowerCase()).toContain("image");
  });

  it("never injects dialogue history, even if some is passed", () => {
    const p = buildUserPrompt({ history: [{ en: "Hi.", th: "สวัสดี" }], mode: "screen" });
    expect(p).not.toContain("Recent lines");
    expect(p).not.toContain("สวัสดี");
  });

  it("embeds typed text when given", () => {
    expect(buildUserPrompt({ history: [], mode: "screen", text: "Attack 12" })).toContain("Attack 12");
  });

  it("still uses history in dialogue mode", () => {
    const p = buildUserPrompt({ history: [{ en: "Hi.", th: "สวัสดี" }], mode: "dialogue" });
    expect(p).toContain("Recent lines");
  });
});
