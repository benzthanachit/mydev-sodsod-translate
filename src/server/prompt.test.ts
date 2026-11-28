import { describe, it, expect } from "vitest";
import { buildSystemInstruction, buildUserPrompt, formatGlossary } from "./prompt";
import type { GameProfile } from "./types";

const profile: GameProfile = {
  title: "The Legend of Zelda: Breath of the Wild",
  summary: "Link wakes after 100 years to defeat Calamity Ganon.",
  rules: ["Keep button names like A and B unchanged."],
  glossary: [
    { term: "Sheikah Slate", thai: "แผ่นชีคาห์", note: "Link's tablet" },
    { term: "Korok", thai: "โคร็อก" },
  ],
  characters: [
    { name: "Impa", thaiName: "อิมปา", style: "elderly, formal, respectful; uses ท่าน" },
    { name: "Revali", thaiName: "เรวาลี", style: "arrogant, sarcastic" },
  ],
};

describe("formatGlossary", () => {
  it("lists 'term -> thai' lines in thai name style", () => {
    const out = formatGlossary(profile.glossary, "thai");
    expect(out).toContain("Sheikah Slate → แผ่นชีคาห์");
    expect(out).toContain("Korok → โคร็อก");
  });

  it("includes notes in parentheses", () => {
    expect(formatGlossary(profile.glossary, "thai")).toContain("(Link's tablet)");
  });

  it("keeps proper nouns in English in english name style", () => {
    const out = formatGlossary(profile.glossary, "english");
    expect(out).toContain("Sheikah Slate");
    expect(out).not.toContain("แผ่นชีคาห์");
  });

  it("returns an empty string for an empty glossary", () => {
    expect(formatGlossary([], "thai")).toBe("");
  });
});

describe("buildSystemInstruction", () => {
  const sys = buildSystemInstruction(profile, { nameStyle: "thai" });

  it("names the game", () => {
    expect(sys).toContain("The Legend of Zelda: Breath of the Wild");
  });

  it("includes the glossary and the character style notes", () => {
    expect(sys).toContain("Korok → โคร็อก");
    expect(sys).toContain("Impa");
    expect(sys).toContain("elderly, formal, respectful");
    expect(sys).toContain("Revali");
  });

  it("includes game-specific rules", () => {
    expect(sys).toContain("Keep button names like A and B unchanged.");
  });

  it("defines the strict output protocol including NO_TEXT", () => {
    expect(sys).toContain("SPEAKER:");
    expect(sys).toContain("EN:");
    expect(sys).toContain("TH:");
    expect(sys).toContain("NO_TEXT");
  });

  it("requires speaker names in English and character voices to be honoured", () => {
    expect(sys).toContain("always in English");
    expect(sys.toLowerCase()).toContain("speech style");
    expect(sys.toLowerCase()).toContain("pronoun");
  });

  it("asks for Thai output and forbids explanations", () => {
    expect(sys.toLowerCase()).toContain("thai");
    expect(sys.toLowerCase()).toContain("no explanation");
  });

  it("changes the proper-noun instruction with the name style", () => {
    const eng = buildSystemInstruction(profile, { nameStyle: "english" });
    expect(eng).not.toBe(sys);
    expect(eng.toLowerCase()).toContain("latin");
    expect(sys.toLowerCase()).toContain("thai script");
  });

  it("is deterministic so the prefix stays cache-friendly", () => {
    expect(buildSystemInstruction(profile, { nameStyle: "thai" })).toBe(sys);
  });
});

describe("buildUserPrompt", () => {
  it("asks to read the attached image when there is no text", () => {
    const p = buildUserPrompt({ history: [] });
    expect(p.toLowerCase()).toContain("image");
  });

  it("embeds source text when provided", () => {
    const p = buildUserPrompt({ text: "Hyah ha ha ha!", history: [] });
    expect(p).toContain("Hyah ha ha ha!");
  });

  it("tells the model who is speaking when the speaker is known", () => {
    const p = buildUserPrompt({ text: "Hi.", history: [], speaker: "Impa" });
    expect(p).toContain("Speaker shown on screen: Impa");
  });

  it("does not mention a speaker when unknown or in screen mode", () => {
    expect(buildUserPrompt({ text: "Hi.", history: [] })).not.toContain("Speaker shown");
    expect(buildUserPrompt({ text: "Hi.", history: [], speaker: "Impa", mode: "screen" })).not.toContain("Speaker shown");
  });

  it("omits the history section when there is none", () => {
    expect(buildUserPrompt({ history: [] })).not.toContain("Recent lines");
  });

  it("lists recent lines oldest to newest with speakers", () => {
    const p = buildUserPrompt({
      history: [
        { speaker: "Impa", en: "First.", th: "แรก" },
        { en: "Second.", th: "สอง" },
      ],
    });
    expect(p).toContain("Recent lines");
    expect(p.indexOf("First.")).toBeLessThan(p.indexOf("Second."));
    expect(p).toContain("Impa");
    expect(p).toContain("แรก");
  });
});

describe("buildUserPrompt with text that is already known", () => {
  it("tells the model not to echo the English back, to save output tokens", () => {
    expect(buildUserPrompt({ text: "Hi.", history: [] })).toContain("leave out the EN: line");
    expect(buildUserPrompt({ text: "Hi.", history: [], mode: "screen" })).toContain("leave out the EN: line");
  });

  it("puts that instruction before the text, so the text stays last", () => {
    const p = buildUserPrompt({ text: "Hi there.", history: [] });
    expect(p.endsWith("Translate this source text now:\nHi there.")).toBe(true);
  });

  it("does not say it when the model has to read an image", () => {
    expect(buildUserPrompt({ history: [] })).not.toContain("leave out the EN: line");
  });
});
