import type { GameProfile, GlossaryEntry, NameStyle, TranslateMode, Turn } from "./types";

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
  /** dialogue (default): NPC speech and subtitles. screen: quest / item / menu text. */
  mode?: TranslateMode;
  /** Append the profile's background and extra names (dialogue + Thai names only). Off by default. */
  withReference?: boolean;
}

export interface SystemPrompts {
  /** The prompt to use (and cache) when caching works. */
  system: string;
  /** What to send instead when it does not: the plain prompt, without the examples. */
  fallback?: string;
  cacheable: boolean;
}

/**
 * Dialogue prompts come in two sizes: the full one (with the reference notes) is big enough to be
 * cached, where its tokens cost ~10% of normal input; the plain one is the safe fallback, so a
 * broken cache can never make a call more expensive than before.
 */
export function buildSystemPrompts(profile: GameProfile, opts: { nameStyle: NameStyle; mode?: TranslateMode }): SystemPrompts {
  const mode = opts.mode ?? "dialogue";
  const base = buildSystemInstruction(profile, { nameStyle: opts.nameStyle, mode });
  const hasReference = Boolean(profile.reference && profile.reference.names.length > 0);
  if (!(mode === "dialogue" && opts.nameStyle === "thai" && hasReference)) return { system: base, cacheable: false };
  return {
    system: buildSystemInstruction(profile, { nameStyle: opts.nameStyle, mode, withReference: true }),
    fallback: base,
    cacheable: true,
  };
}

export function nameRule(nameStyle: NameStyle): string {
  return nameStyle === "thai"
    ? "Write character, place and item names in Thai script, following the glossary. For names not in the glossary, transliterate them into Thai script."
    : "Keep all proper nouns (characters, places, items) in Latin script exactly as written, even inside Thai sentences. Translate everything else.";
}

/**
 * The static part of the prompt. It must be byte-for-byte stable between calls
 * so the provider's implicit prefix caching can kick in.
 */
export function buildSystemInstruction(profile: GameProfile, opts: SystemOptions): string {
  return opts.mode === "screen" ? screenInstruction(profile, opts) : dialogueInstruction(profile, opts);
}

function dialogueInstruction(profile: GameProfile, opts: SystemOptions): string {
  const thai = opts.nameStyle === "thai";

  const characters = profile.characters
    .map((c) => `- ${c.name}${thai ? ` (${c.thaiName})` : ""}: ${c.style}`)
    .join("\n");

  const glossary = formatGlossary(profile.glossary, opts.nameStyle);
  const reference = opts.withReference && thai && profile.reference ? profile.reference : undefined;
  const background = reference?.lore
    ? `Background (context only; do not mention it unless the text does):\n${reference.lore}`
    : "";
  const extraNames =
    reference && reference.names.length > 0
      ? `Additional names (use these Thai renderings exactly when the names appear):\n${formatGlossary(reference.names, "thai")}`
      : "";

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
    `Proper nouns: ${nameRule(opts.nameStyle)}`,
    [
      "Rules:",
      "- Use the recent lines for context. Keep pronouns, tone and terminology consistent. If the current text continues a sentence from the previous box, make the Thai flow on from it.",
      "- When the speaker is a listed character, always follow that character's speech style and pronouns below, and never switch to a different register.",
      ...profile.rules.map((r) => `- ${r}`),
    ].join("\n"),
    glossary ? `Glossary:\n${glossary}` : "",
    characters ? `Characters (voice and speech style):\n${characters}` : "",
    background,
    extraNames,
  ];

  return sections.filter(Boolean).join("\n\n");
}

/** Quest text, item names and properties, menus, tutorials: no speaker, many lines. */
function screenInstruction(profile: GameProfile, opts: SystemOptions): string {
  const glossary = formatGlossary(profile.glossary, opts.nameStyle);

  const sections = [
    `You are a live translator for a player. Game: ${profile.title}.`,
    profile.summary,
    [
      "Task: the input is a game screen showing menu, quest, item, map or tutorial text, for example a quest description, an item's name and properties, or a list of stats.",
      "Read ALL the visible text and translate it from English into clear, natural Thai for a player who wants to understand it quickly.",
      "Translate line by line, in the same order, keeping the layout (one output line per source line, blank lines kept).",
      "Give no explanations, notes or commentary.",
    ].join(" "),
    [
      "Output protocol (exactly this, nothing else):",
      "SPEAKER: NONE",
      "EN: <all the English text, transcribed line by line>",
      "TH: <the Thai translation, line by line, in the same order>",
      "If there is no text to translate, output exactly: NO_TEXT",
    ].join("\n"),
    `Proper nouns: ${nameRule(opts.nameStyle)}`,
    [
      "Rules:",
      "- Keep numbers, stat values, units and button names exactly as shown.",
      "- Use the glossary for item, stat and quest terms so they stay consistent across screens. Item and quest names not in the glossary: translate the meaning concisely, or transliterate if it is a proper name.",
      ...profile.rules.map((r) => `- ${r}`),
    ].join("\n"),
    glossary ? `Glossary:\n${glossary}` : "",
  ];

  return sections.filter(Boolean).join("\n\n");
}

export interface UserPromptInput {
  /** Source text when it is already known (typed or OCR); otherwise an image is attached. */
  text?: string;
  history: Turn[];
  mode?: TranslateMode;
  /** Speaker name when it is already known (e.g. read from the name label). Dialogue only. */
  speaker?: string;
}

/** The per-call part of the prompt: recent lines (dialogue only) + what to translate now. */
export function buildUserPrompt({ text, history, mode, speaker }: UserPromptInput): string {
  const screen = mode === "screen";
  const parts: string[] = [];

  if (!screen && history.length > 0) {
    const lines = history.map((t) => {
      const who = t.speaker ? `${t.speaker}: ` : "";
      return `- ${who}"${t.en}" → ${t.th}`;
    });
    parts.push(`Recent lines (oldest first):\n${lines.join("\n")}`);
  }

  if (!screen && speaker) parts.push(`Speaker shown on screen: ${speaker}`);

  if (text !== undefined) {
    // The English is already known, so the model need not echo it back: fewer output tokens, lower cost.
    parts.push("The English is already known: reply with the SPEAKER: and TH: lines only, and leave out the EN: line.");
    parts.push(`Translate this source text now:\n${text}`);
  } else {
    parts.push(
      screen
        ? "Read all the text on the attached game screen image and translate it now."
        : "Read the dialogue or subtitle text in the attached image and translate it now.",
    );
  }

  return parts.join("\n\n");
}
