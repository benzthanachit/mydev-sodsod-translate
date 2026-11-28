import { selectGlossary } from "../prompt-compact";
import type { GameProfile, NameStyle } from "../types";
import type { EvalCase } from "./cases";

export type ViolationKind =
  | "empty"
  | "not_thai"
  | "glossary_missing"
  | "forbidden_register"
  | "must_include_missing"
  | "english_leak"
  | "line_count";

export interface Violation {
  kind: ViolationKind;
  detail: string;
}

/**
 * Particles that break a character's voice. Deliberately short and conservative:
 * these are hard "never" cases from the game profile, not matters of taste.
 */
export const VOICE_RULES: Record<string, { forbid: string[] }> = {
  Impa: { forbid: ["ค่ะ", "คะ", "ครับ"] },
  Revali: { forbid: ["ค่ะ", "คะ", "ครับ"] },
  Daruk: { forbid: ["ค่ะ", "คะ", "ครับ"] },
  "King Rhoam": { forbid: ["ค่ะ", "คะ", "ครับ"] },
  "Great Deku Tree": { forbid: ["ค่ะ", "คะ", "ครับ"] },
  Mipha: { forbid: ["ครับ"] },
  Zelda: { forbid: ["ครับ"] },
  Urbosa: { forbid: ["ครับ"] },
  Paya: { forbid: ["ครับ"] },
  Purah: { forbid: ["ครับ"] },
  Robbie: { forbid: ["ค่ะ", "คะ"] },
  Sidon: { forbid: ["ค่ะ", "คะ"] },
};

const THAI_CHAR = /[฀-๿]/;
const nonEmptyLines = (s: string) => s.split("\n").filter((l) => l.trim() !== "");

/**
 * Hard, mechanical checks of one answer against the game profile. These catch the cheap,
 * objective failures (missing glossary terms, wrong register, leaked English, merged lines),
 * so the judge and the human only have to weigh the subtle things.
 */
export function checkOutput(
  c: EvalCase,
  parsed: { th: string },
  profile: GameProfile,
  nameStyle: NameStyle = "thai",
): Violation[] {
  const th = parsed.th.trim();
  if (!th) return [{ kind: "empty", detail: "No translation was produced." }];

  const out: Violation[] = [];
  if (!THAI_CHAR.test(th)) out.push({ kind: "not_thai", detail: "The answer contains no Thai characters." });

  // Glossary: exact-case, whole-word matches only, so ordinary words ("attack") do not trigger it.
  for (const e of selectGlossary(profile.glossary, c.source, { caseSensitive: true, suffixes: false })) {
    const expected = nameStyle === "thai" ? e.thai : e.term;
    if (!th.includes(expected)) out.push({ kind: "glossary_missing", detail: `${e.term} → ${expected}` });
  }

  const rule = c.speaker ? VOICE_RULES[c.speaker] : undefined;
  if (rule) {
    // "คะแนน" (score) contains "คะ" but is not a polite particle.
    const scrubbed = th.replaceAll("คะแนน", "");
    for (const f of rule.forbid) {
      if (scrubbed.includes(f)) {
        out.push({ kind: "forbidden_register", detail: `"${f}" does not fit ${c.speaker}` });
      }
    }
  }

  for (const m of c.mustInclude ?? []) {
    if (!th.includes(m)) out.push({ kind: "must_include_missing", detail: `missing "${m}"` });
  }

  if (nameStyle === "thai") {
    const words = [...new Set(th.match(/[A-Za-z]{3,}/g) ?? [])];
    if (words.length > 0) out.push({ kind: "english_leak", detail: `English left in the answer: ${words.join(", ")}` });
  }

  if (c.mode === "screen") {
    const want = nonEmptyLines(c.source).length;
    const got = nonEmptyLines(th).length;
    if (want !== got) out.push({ kind: "line_count", detail: `expected ${want} lines, got ${got}` });
  }

  return out;
}
