export type NameStyle = "thai" | "english";

/** One translated dialogue box, kept so later boxes stay consistent. */
export interface Turn {
  speaker?: string;
  en: string;
  th: string;
}

export interface Usage {
  inputTokens: number;
  outputTokens: number;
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

/** Everything the model needs to know about one game. */
export interface GameProfile {
  title: string;
  summary: string;
  rules: string[];
  glossary: GlossaryEntry[];
  characters: CharacterNote[];
}
