import type { GameProfile } from "../types";

/** For any game that has no notes of its own: no glossary, no characters, just good general rules. */
export const generic: GameProfile = {
  title: "a video game (title not specified)",
  summary:
    "Text comes from the game's dialogue, subtitles, quests, items, menus and tutorials. Nothing is known about the game in advance, so infer names and terms from the text itself.",
  rules: [
    "Keep button names and icons (A, B, X, Y, L, R, ZL, ZR, LB, RB, +, -) exactly as they are.",
    "Keep numbers, stats and units exactly as shown.",
    "Translate meaning and tone, not word for word. Use natural spoken Thai that reads quickly.",
    "Do not add information, jokes or spoilers that are not in the source text.",
    "Keep a name spelled the same way every time it appears; transliterate names that have no Thai form.",
    "Match each speaker's personality (formal, playful, gruff) with a matching Thai register, and keep it consistent.",
  ],
  glossary: [],
  characters: [],
};
