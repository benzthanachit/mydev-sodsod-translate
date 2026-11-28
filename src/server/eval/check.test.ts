import { describe, it, expect } from "vitest";
import { checkOutput, VOICE_RULES } from "./check";
import type { EvalCase } from "./cases";
import type { GameProfile } from "../types";

const profile: GameProfile = {
  title: "Test Game",
  summary: "x",
  rules: [],
  glossary: [
    { term: "Sheikah Slate", thai: "แผ่นศิลาชีคาห์" },
    { term: "Korok", thai: "โคร็อก" },
    { term: "Durability", thai: "ความทนทาน" },
    { term: "Attack", thai: "พลังโจมตี" },
  ],
  characters: [],
};

const dialogue = (over: Partial<EvalCase> = {}): EvalCase => ({
  id: "t",
  label: "t",
  mode: "dialogue",
  speaker: "Impa",
  source: "The Sheikah Slate is yours.",
  ...over,
});

const kinds = (c: EvalCase, th: string, style: "thai" | "english" = "thai") =>
  checkOutput(c, { th }, profile, style).map((v) => v.kind);

describe("checkOutput", () => {
  it("flags an empty answer and nothing else", () => {
    expect(kinds(dialogue(), "   ")).toEqual(["empty"]);
  });

  it("flags an answer with no Thai characters", () => {
    expect(kinds(dialogue(), "The slate is yours")).toContain("not_thai");
  });

  it("passes a clean translation", () => {
    expect(kinds(dialogue(), "แผ่นศิลาชีคาห์เป็นของท่านแล้ว")).toEqual([]);
  });

  it("requires the glossary rendering for terms in the source", () => {
    const v = checkOutput(dialogue(), { th: "แผ่นหินเป็นของท่านแล้ว" }, profile);
    expect(v.map((x) => x.kind)).toContain("glossary_missing");
    expect(v.find((x) => x.kind === "glossary_missing")!.detail).toContain("Sheikah Slate");
  });

  it("matches glossary terms case-sensitively so ordinary words do not trigger it", () => {
    const c = dialogue({ speaker: undefined, source: "He will attack at dawn." });
    expect(kinds(c, "เขาจะบุกตอนรุ่งสาง")).toEqual([]);
    const c2 = dialogue({ speaker: undefined, source: "Attack 52" });
    expect(kinds(c2, "พลังโจมตี 52")).toEqual([]);
    expect(kinds(c2, "พลัง 52")).toContain("glossary_missing");
  });

  it("flags register that does not fit the speaker (Impa never says ค่ะ)", () => {
    const v = checkOutput(dialogue({ source: "Welcome." }), { th: "ยินดีต้อนรับค่ะ" }, profile);
    expect(v.map((x) => x.kind)).toContain("forbidden_register");
    expect(v.find((x) => x.kind === "forbidden_register")!.detail).toContain("ค่ะ");
  });

  it("does not apply voice rules to unknown or missing speakers", () => {
    expect(kinds(dialogue({ speaker: undefined, source: "Welcome." }), "ยินดีต้อนรับค่ะ")).toEqual([]);
  });

  it("knows voice rules for the main characters", () => {
    expect(VOICE_RULES.Revali?.forbid).toEqual(expect.arrayContaining(["ค่ะ", "คะ"]));
    expect(VOICE_RULES.Impa?.forbid).toEqual(expect.arrayContaining(["ค่ะ"]));
  });

  it("flags required phrases that are missing", () => {
    const c = dialogue({ speaker: undefined, source: "Hyah ha ha ha!", mustInclude: ["ฮิยาฮาฮาฮา"] });
    expect(kinds(c, "ฮ่าฮ่าฮ่า")).toContain("must_include_missing");
    expect(kinds(c, "ฮิยาฮาฮาฮา! ยินดีต้อนรับ")).toEqual([]);
  });

  it("flags Latin words left untranslated (thai name style)", () => {
    const c = dialogue({ speaker: undefined, source: "Go home." });
    const v = checkOutput(c, { th: "ไปที่ Hyrule กันเถอะ" }, profile);
    expect(v.map((x) => x.kind)).toContain("english_leak");
    expect(v.find((x) => x.kind === "english_leak")!.detail).toContain("Hyrule");
  });

  it("allows button names, numbers and short tokens", () => {
    const c = dialogue({ speaker: undefined, source: "Press A or ZL. 5 stamps." });
    expect(kinds(c, "กด A หรือ ZL ปักได้ 5 อัน")).toEqual([]);
  });

  it("in english name style, requires the English term and allows Latin words", () => {
    const c = dialogue({ speaker: undefined, source: "The Korok hides." });
    expect(kinds(c, "Korok ซ่อนอยู่", "english")).toEqual([]);
    expect(kinds(c, "โคร็อกซ่อนอยู่", "english")).toContain("glossary_missing");
  });

  it("screen mode: one Thai line per source line", () => {
    const c: EvalCase = { id: "s", label: "s", mode: "screen", source: "Attack 52\nDurability 80\n\nSet Bonus: none" };
    expect(kinds(c, "พลังโจมตี 52\nความทนทาน 80\nโบนัสชุด: ไม่มี")).toEqual([]);
    expect(kinds(c, "พลังโจมตี 52 ความทนทาน 80 โบนัสชุด: ไม่มี")).toContain("line_count");
  });

  it("collects several problems at once", () => {
    const v = kinds(dialogue({ source: "The Korok is here." }), "ที่นี่ค่ะ Hyrule");
    expect(v).toEqual(expect.arrayContaining(["glossary_missing", "forbidden_register", "english_leak"]));
  });
});
