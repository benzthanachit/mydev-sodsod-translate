import { describe, it, expect } from "vitest";
import { JUDGE_SYSTEM, buildJudgePrompt, parseJudgeResult } from "./judge";
import type { EvalCase } from "./cases";
import type { GameProfile } from "../types";

const profile: GameProfile = {
  title: "Test Game",
  summary: "x",
  rules: [],
  glossary: [{ term: "Korok", thai: "โคร็อก" }, { term: "Durability", thai: "ความทนทาน" }],
  characters: [{ name: "Impa", thaiName: "อิมปา", style: "elderly and formal; uses ข้า and ท่าน" }],
};

const c: EvalCase = {
  id: "t",
  label: "t",
  mode: "dialogue",
  speaker: "Impa",
  source: "The Koroks guard the seed.",
};

const good = (flipNote = "") =>
  `{"A":{"accuracy":4,"fluency":4,"voice":3,"glossary":5},"B":{"accuracy":5,"fluency":2,"voice":4,"glossary":1},"comment":"ok${flipNote}"}`;

describe("JUDGE_SYSTEM", () => {
  it("asks for strict, JSON-only evaluation", () => {
    expect(JUDGE_SYSTEM.toLowerCase()).toContain("strict");
    expect(JUDGE_SYSTEM).toContain("JSON");
  });
});

describe("buildJudgePrompt", () => {
  const p = buildJudgePrompt({ c, profile, first: "คำแปลแรก", second: "คำแปลสอง" });

  it("shows the source text and who is speaking, with their style", () => {
    expect(p).toContain("The Koroks guard the seed.");
    expect(p).toContain("Impa");
    expect(p).toContain("elderly and formal");
  });

  it("lists the glossary terms that apply, and only those", () => {
    expect(p).toContain("Korok → โคร็อก");
    expect(p).not.toContain("Durability");
  });

  it("presents both translations in the given order", () => {
    expect(p.indexOf("คำแปลแรก")).toBeGreaterThan(-1);
    expect(p.indexOf("คำแปลแรก")).toBeLessThan(p.indexOf("คำแปลสอง"));
    expect(p).toContain("Translation A");
    expect(p).toContain("Translation B");
  });

  it("names the four criteria and the 1-5 scale and the JSON shape", () => {
    for (const k of ["accuracy", "fluency", "voice", "glossary"]) expect(p).toContain(k);
    expect(p).toContain("1 to 5");
    expect(p).toContain('"A"');
    expect(p).toContain('"comment"');
  });

  it("does not reveal which translation is the baseline", () => {
    expect(p.toLowerCase()).not.toContain("baseline");
    expect(p.toLowerCase()).not.toContain("gemini");
    expect(p.toLowerCase()).not.toContain("local");
  });

  it("for screen text, says the layout must be kept line by line", () => {
    const sp = buildJudgePrompt({ c: { ...c, mode: "screen", speaker: undefined }, profile, first: "ก", second: "ข" });
    expect(sp.toLowerCase()).toContain("line by line");
  });
});

describe("parseJudgeResult", () => {
  it("maps A to the candidate when the order was not flipped", () => {
    const r = parseJudgeResult(good(), false)!;
    expect(r.candidate).toEqual({ accuracy: 4, fluency: 4, voice: 3, glossary: 5 });
    expect(r.baseline).toEqual({ accuracy: 5, fluency: 2, voice: 4, glossary: 1 });
    expect(r.comment).toBe("ok");
  });

  it("maps B to the candidate when the order was flipped", () => {
    const r = parseJudgeResult(good(), true)!;
    expect(r.candidate).toEqual({ accuracy: 5, fluency: 2, voice: 4, glossary: 1 });
    expect(r.baseline).toEqual({ accuracy: 4, fluency: 4, voice: 3, glossary: 5 });
  });

  it("copes with code fences and chatter around the JSON", () => {
    const r = parseJudgeResult("Here you go:\n```json\n" + good() + "\n```\nHope it helps!", false);
    expect(r?.candidate.accuracy).toBe(4);
  });

  it("rewrites 'Translation A/B' in the comment into the real names (the order is random)", () => {
    const raw = (c: string) =>
      `{"A":{"accuracy":4,"fluency":4,"voice":3,"glossary":5},"B":{"accuracy":5,"fluency":5,"voice":4,"glossary":5},"comment":"${c}"}`;
    const c = "Translation A keeps the formal voice, whereas Translation B is casual.";
    expect(parseJudgeResult(raw(c), false)?.comment).toBe(
      "โมเดลในเครื่อง keeps the formal voice, whereas Gemini is casual.",
    );
    expect(parseJudgeResult(raw(c), true)?.comment).toBe(
      "Gemini keeps the formal voice, whereas โมเดลในเครื่อง is casual.",
    );
  });

  it("leaves other uses of the letters A and B alone (button names)", () => {
    const raw =
      '{"A":{"accuracy":4,"fluency":4,"voice":3,"glossary":5},"B":{"accuracy":5,"fluency":5,"voice":4,"glossary":5},"comment":"Keeps the A button."}';
    expect(parseJudgeResult(raw, false)?.comment).toBe("Keeps the A button.");
  });

  it("treats a missing comment as empty", () => {
    const raw = '{"A":{"accuracy":3,"fluency":3,"voice":3,"glossary":3},"B":{"accuracy":3,"fluency":3,"voice":3,"glossary":3}}';
    expect(parseJudgeResult(raw, false)?.comment).toBe("");
  });

  it("rejects anything that is not a full, valid 1-5 integer scoring", () => {
    const bad = [
      "not json at all",
      '{"A":{"accuracy":4,"fluency":4,"voice":3,"glossary":5}}', // no B
      '{"A":{"accuracy":0,"fluency":4,"voice":3,"glossary":5},"B":{"accuracy":4,"fluency":4,"voice":3,"glossary":5}}',
      '{"A":{"accuracy":6,"fluency":4,"voice":3,"glossary":5},"B":{"accuracy":4,"fluency":4,"voice":3,"glossary":5}}',
      '{"A":{"accuracy":"4","fluency":4,"voice":3,"glossary":5},"B":{"accuracy":4,"fluency":4,"voice":3,"glossary":5}}',
      '{"A":{"accuracy":3.5,"fluency":4,"voice":3,"glossary":5},"B":{"accuracy":4,"fluency":4,"voice":3,"glossary":5}}',
      '{"A":{"accuracy":4,"fluency":4,"voice":3},"B":{"accuracy":4,"fluency":4,"voice":3,"glossary":5}}',
    ];
    for (const raw of bad) expect(parseJudgeResult(raw, false), raw).toBeUndefined();
  });
});
