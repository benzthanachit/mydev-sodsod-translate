import { formatGlossary, nameRule } from "./prompt";
import type { CharacterNote, GameProfile, GlossaryEntry, NameStyle, TranslateMode, Turn } from "./types";

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Only the glossary entries that actually occur in `text` (case-insensitive, whole words,
 * with plural / possessive tolerance). A short term that appears only inside a longer
 * matched term ("Sheikah" inside "Sheikah Slate") is dropped.
 */
export interface SelectOptions {
  /** Match the exact capitalisation of the term (default false). */
  caseSensitive?: boolean;
  /** Accept plural / possessive endings (default true). */
  suffixes?: boolean;
}

export function selectGlossary(entries: GlossaryEntry[], text: string, opts: SelectOptions = {}): GlossaryEntry[] {
  type Hit = { entry: GlossaryEntry; ranges: Array<[number, number]> };
  const hits: Hit[] = [];
  const suffix = opts.suffixes === false ? "" : "(?:'s|’s|es|s)?";
  const flags = opts.caseSensitive ? "g" : "gi";

  for (const entry of entries) {
    const re = new RegExp(`(?<![A-Za-z])${escapeRe(entry.term)}${suffix}(?![A-Za-z])`, flags);
    const ranges: Array<[number, number]> = [];
    for (const m of text.matchAll(re)) ranges.push([m.index ?? 0, (m.index ?? 0) + m[0].length]);
    if (ranges.length > 0) hits.push({ entry, ranges });
  }

  hits.sort((a, b) => b.entry.term.length - a.entry.term.length);
  const covered: Array<[number, number]> = [];
  const kept: GlossaryEntry[] = [];
  for (const h of hits) {
    const hasFreeMatch = h.ranges.some(([s, e]) => !covered.some(([cs, ce]) => s >= cs && e <= ce));
    if (!hasFreeMatch) continue;
    kept.push(h.entry);
    covered.push(...h.ranges);
  }

  const order = new Map(entries.map((e, i) => [e, i] as const));
  return kept.sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
}

export function selectCharacter(characters: CharacterNote[], speaker: string | undefined): CharacterNote | undefined {
  if (!speaker) return undefined;
  const key = speaker.trim().toLowerCase();
  return characters.find((c) => c.name.toLowerCase() === key);
}

export interface CompactInput {
  mode: TranslateMode;
  nameStyle: NameStyle;
  text: string;
  speaker?: string;
  history: Turn[];
}

/**
 * A short prompt for small on-device models: only the glossary terms and speaker style that
 * matter for this line, and Thai-only output (the source text is already known, e.g. from OCR).
 * Much less to prefill than the full prompt, which matters on a phone.
 */
export function buildCompactPrompt(profile: GameProfile, input: CompactInput): { system: string; user: string } {
  const screen = input.mode === "screen";
  const hits = selectGlossary(profile.glossary, input.text);
  const glossary = formatGlossary(hits, input.nameStyle);
  const rules = profile.rules.map((r) => `- ${r}`);

  const system: string[] = [];
  if (screen) {
    system.push(
      `You are a live translator for ${profile.title}.`,
      "Translate the English menu, quest or item text into clear Thai. Translate line by line, in the same order, one output line per source line. Output only the Thai translation, with no notes or explanations.",
      `Proper nouns: ${nameRule(input.nameStyle)}`,
      ["Rules:", "- Keep numbers, stat values, units and button names exactly as shown.", ...rules].join("\n"),
    );
  } else {
    system.push(
      `You are a live subtitle translator for ${profile.title}.`,
      "Translate the English game text into natural, spoken Thai that suits the speaker. Output only the Thai translation, with no notes or explanations. Keep it concise.",
      `Proper nouns: ${nameRule(input.nameStyle)}`,
      ["Rules:", "- Keep pronouns, tone and terms consistent with the recent lines.", ...rules].join("\n"),
    );
  }
  if (glossary) system.push(`Glossary (use exactly):\n${glossary}`);

  const character = screen ? undefined : selectCharacter(profile.characters, input.speaker);
  if (character) {
    const name = input.nameStyle === "thai" ? `${character.name} (${character.thaiName})` : character.name;
    system.push(`Speaker style: ${name}: ${character.style}`);
  }

  // Small on-device models benefit most from a couple of worked examples of this very speaker.
  if (!screen && input.speaker && input.nameStyle === "thai") {
    const who = input.speaker.trim().toLowerCase();
    const own = (profile.examples ?? []).filter((e) => e.speaker?.toLowerCase() === who).slice(0, 2);
    if (own.length > 0) {
      const lines = own.map((e) => `- "${e.en.replaceAll("\n", " / ")}" → ${e.th.replaceAll("\n", " / ")}`);
      system.push(`Examples of how ${input.speaker} sounds:\n${lines.join("\n")}`);
    }
  }

  const user: string[] = [];
  if (!screen && input.history.length > 0) {
    const lines = input.history.map((t) => `- ${t.speaker ? `${t.speaker}: ` : ""}"${t.en}" → ${t.th}`);
    user.push(`Recent lines (oldest first):\n${lines.join("\n")}`);
  }
  if (!screen && input.speaker) user.push(`Speaker: ${input.speaker}`);
  user.push(`Text:\n${input.text}`);

  return { system: system.join("\n\n"), user: user.join("\n\n") };
}
