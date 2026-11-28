import type { GameProfile, GlossaryEntry, NameStyle, Turn } from "./types";

/** One glossary line per term. In english style the Thai rendering is omitted. */
export function formatGlossary(entries: GlossaryEntry[], nameStyle: NameStyle): string {
  return entries
    .map((e) => {
      const note = e.note ? ` (${e.note})` : "";
      return nameStyle === "thai" ? `- ${e.term} → ${e.thai}${note}` : `- ${e.term}${note}`;
    })
    .join("\n");
}

export interface SystemOptions {
  nameStyle: NameStyle;
}

/**
 * The static part of the prompt. It must be byte-for-byte stable between calls
 * so the provider's implicit prefix caching can kick in.
 */
export function buildSystemInstruction(profile: GameProfile, opts: SystemOptions): string {
  const thai = opts.nameStyle === "thai";

  const nameRule = thai
    ? "Write character, place and item names in Thai script, following the glossary. For names not in the glossary, transliterate them into Thai script."
    : "Keep all proper nouns (characters, places, items) in Latin script exactly as written, even inside Thai sentences. Translate everything else.";

  const characters = profile.characters
    .map((c) => `- ${c.name}${thai ? ` (${c.thaiName})` : ""}: ${c.style}`)
    .join("\n");

  const glossary = formatGlossary(profile.glossary, opts.nameStyle);

  const sections = [
    `You are a live subtitle translator for a player. Game: ${profile.title}.`,
    profile.summary,
    [
      "Task: read the dialogue, subtitle or story text and translate it from English into natural, spoken Thai that fits the speaker's personality and the game's tone.",
      "The result is shown as a subtitle while the player is playing, so keep it concise and easy to read at a glance.",
      "Give no explanations, notes or commentary.",
    ].join(" "),
    [
      "Output protocol (exactly this, nothing else):",
      "SPEAKER: <speaker name exactly as shown on screen, always in English (e.g. Impa), or NONE>",
      "EN: <the English source text, transcribed exactly>",
      "TH: <the Thai translation>",
      "If there is no dialogue or story text to translate, output exactly: NO_TEXT",
    ].join("\n"),
    `Proper nouns: ${nameRule}`,
    [
      "Rules:",
      "- Use the recent lines for context. Keep pronouns, tone and terminology consistent. If the current text continues a sentence from the previous box, make the Thai flow on from it.",
      "- When the speaker is a listed character, always follow that character's speech style and pronouns below, and never switch to a different register.",
      ...profile.rules.map((r) => `- ${r}`),
    ].join("\n"),
    glossary ? `Glossary:\n${glossary}` : "",
    characters ? `Characters (voice and speech style):\n${characters}` : "",
  ];

  return sections.filter(Boolean).join("\n\n");
}

export interface UserPromptInput {
  /** Source text when it is already known (typed or OCR); otherwise an image is attached. */
  text?: string;
  history: Turn[];
}

/** The per-call part of the prompt: recent lines + what to translate now. */
export function buildUserPrompt({ text, history }: UserPromptInput): string {
  const parts: string[] = [];

  if (history.length > 0) {
    const lines = history.map((t) => {
      const who = t.speaker ? `${t.speaker}: ` : "";
      return `- ${who}"${t.en}" → ${t.th}`;
    });
    parts.push(`Recent lines (oldest first):\n${lines.join("\n")}`);
  }

  parts.push(
    text !== undefined
      ? `Translate this source text now:\n${text}`
      : "Read the dialogue or subtitle text in the attached image and translate it now.",
  );

  return parts.join("\n\n");
}
