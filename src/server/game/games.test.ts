import { describe, it, expect } from "vitest";
import { botw } from "./botw";
import { DEFAULT_GAME, GAMES, findGame } from "./index";

describe("game registry", () => {
  it("lists each game once, with BOTW as the default", () => {
    const ids = GAMES.map((g) => g.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain(DEFAULT_GAME);
    expect(findGame(DEFAULT_GAME)?.profile).toBe(botw);
  });

  it("uses safe ids and readable names", () => {
    for (const g of GAMES) {
      expect(g.id).toMatch(/^[a-z0-9-]{1,32}$/);
      expect(g.name.trim().length).toBeGreaterThan(2);
    }
  });

  it("finds nothing for an unknown game", () => {
    expect(findGame("nope")).toBeUndefined();
  });

  it("has a generic profile for games without their own notes", () => {
    const generic = findGame("generic")!.profile;
    expect(generic.glossary).toEqual([]);
    expect(generic.characters).toEqual([]);
    expect(generic.rules.join(" ").toLowerCase()).toContain("button");
  });
});

describe.each(GAMES)("profile: $id", ({ profile }) => {
  it("is well formed", () => {
    expect(profile.title.trim()).not.toBe("");
    expect(profile.summary.length).toBeGreaterThan(20);
    for (const e of profile.glossary) {
      expect(e.term.trim()).not.toBe("");
      expect(e.thai.trim()).not.toBe("");
    }
    for (const c of profile.characters) {
      expect(c.thaiName.trim()).not.toBe("");
      expect(c.style.trim().length).toBeGreaterThan(10);
    }
  });

  it("has no duplicate glossary terms or characters", () => {
    const terms = profile.glossary.map((e) => e.term.toLowerCase());
    expect(new Set(terms).size).toBe(terms.length);
    const names = profile.characters.map((c) => c.name.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
  });
});

describe("Tears of the Kingdom profile", () => {
  const totk = findGame("totk")!.profile;

  it("covers the new core vocabulary", () => {
    const terms = totk.glossary.map((e) => e.term);
    for (const t of ["Ultrahand", "Fuse", "Ascend", "Recall", "Autobuild", "Zonai", "Sky Islands", "The Depths", "Gloom", "Rauru", "Ganondorf"]) {
      expect(terms, `missing ${t}`).toContain(t);
    }
  });

  it("spells shared names exactly as BOTW does, so a player sees one Thai spelling across both games", () => {
    const botwThai = new Map(botw.glossary.map((e) => [e.term, e.thai]));
    const shared = totk.glossary.filter((e) => botwThai.has(e.term));
    expect(shared.length).toBeGreaterThan(8);
    for (const e of shared) expect(e.thai, e.term).toBe(botwThai.get(e.term));
  });

  it("gives its main new characters a voice", () => {
    const names = totk.characters.map((c) => c.name);
    for (const n of ["Rauru", "Mineru", "Tulin", "Riju", "Yunobo", "Ganondorf", "Zelda"]) expect(names, n).toContain(n);
  });
});
