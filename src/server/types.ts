export type NameStyle = "thai" | "english";

/** dialogue: NPC speech and subtitles. screen: quest / item / menu text (many lines, no speaker). */
export type TranslateMode = "dialogue" | "screen";

/** One translated dialogue box, kept so later boxes stay consistent. */
export interface Turn {
  speaker?: string;
  en: string;
  th: string;
}

export interface Usage {
  /** All prompt tokens, including any served from the cache. */
  inputTokens: number;
  outputTokens: number;
  /** How many of inputTokens came from the prompt cache (billed at the cached rate). */
  cachedTokens?: number;
  /** Tokens written into a newly created cache by this call (billed once, at the input rate). */
  cacheWriteTokens?: number;
}

export interface GlossaryEntry {
  term: string;
  thai: string;
  note?: string;
}

export interface CharacterNote {
  name: string;
  thaiName: string;
  /** How the character talks, and how that should sound in Thai. */
  style: string;
}

/** A worked example of the expected Thai for one line (few-shot). */
export interface StyleExample {
  speaker?: string;
  en: string;
  th: string;
}

/** Everything the model needs to know about one game. */
export interface GameProfile {
  title: string;
  summary: string;
  rules: string[];
  glossary: GlossaryEntry[];
  characters: CharacterNote[];
  /**
   * Few-shot examples of in-character Thai. They are only sent as part of the cached prompt
   * (cached tokens are billed at a fraction of normal input), never in the plain fallback.
   */
  examples?: StyleExample[];
}
