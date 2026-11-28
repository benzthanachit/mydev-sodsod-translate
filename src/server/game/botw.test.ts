import { describe, it, expect } from "vitest";
import { botw } from "./botw";

describe("BOTW game profile", () => {
  it("identifies the game", () => {
    expect(botw.title).toContain("Breath of the Wild");
    expect(botw.summary.length).toBeGreaterThan(20);
  });

  it("has well-formed glossary entries", () => {
    expect(botw.glossary.length).toBeGreaterThan(30);
    for (const e of botw.glossary) {
      expect(e.term.trim()).not.toBe("");
      expect(e.thai.trim()).not.toBe("");
    }
  });

  it("has no duplicate glossary terms (case-insensitive)", () => {
    const seen = new Set<string>();
    for (const e of botw.glossary) {
      const k = e.term.toLowerCase();
      expect(seen.has(k), `duplicate glossary term: ${e.term}`).toBe(false);
      seen.add(k);
    }
  });

  it("covers the core vocabulary", () => {
    const terms = botw.glossary.map((e) => e.term);
    for (const t of ["Link", "Zelda", "Hyrule", "Sheikah Slate", "Korok", "Divine Beast", "Calamity Ganon"]) {
      expect(terms, `missing ${t}`).toContain(t);
    }
  });

  it("covers quest and item-screen vocabulary for the screen mode", () => {
    const terms = botw.glossary.map((e) => e.term);
    for (const t of ["Main Quest", "Side Adventure", "Shrine Quest", "Attack", "Durability", "Defense", "Stamina", "Set Bonus"]) {
      expect(terms, `missing ${t}`).toContain(t);
    }
  });

  it("has a speech style for each main character", () => {
    const names = botw.characters.map((c) => c.name);
    for (const n of ["Zelda", "Impa", "Purah", "Mipha", "Daruk", "Revali", "Urbosa", "Sidon", "Kass", "Beedle", "Hestu"]) {
      expect(names, `missing character ${n}`).toContain(n);
    }
    for (const c of botw.characters) {
      expect(c.thaiName.trim()).not.toBe("");
      expect(c.style.trim().length).toBeGreaterThan(10);
    }
  });

  it("has no duplicate characters", () => {
    const names = botw.characters.map((c) => c.name.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
  });

  it("has translation rules for UI text such as button prompts", () => {
    expect(botw.rules.join(" ").toLowerCase()).toContain("button");
  });
});
