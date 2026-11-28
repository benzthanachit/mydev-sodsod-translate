export interface SplitText {
  speaker?: string;
  text: string;
}

/** One to three capitalised words, nothing else: "Impa", "King Rhoam", "Great Deku Tree". */
const NAME = /^[A-Z][A-Za-z'’-]*(?:\s+[A-Z][A-Za-z'’-]*){0,2}$/;
const STARTS_A_SENTENCE = /^["“'‘(\-–—A-Z0-9]/;

/**
 * Dialogue boxes show the speaker's name on its own line above the text. When OCR returns both, split
 * them: the name goes to the model as the speaker, and the rest is what to translate.
 */
export function splitSpeaker(raw: string): SplitText {
  const lines = raw.split("\n").map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return { text: lines.join("\n") };
  const candidate = lines[0]!.replace(/:$/, "").trim();
  if (candidate.length >= 2 && candidate.length <= 24 && NAME.test(candidate) && STARTS_A_SENTENCE.test(lines[1]!)) {
    return { speaker: candidate, text: lines.slice(1).join("\n") };
  }
  // OCR sometimes lower-cases a name ("impa"). Take a lone short word that way only if the next line starts a new sentence.
  if (/^[a-z][a-z'’-]{2,15}$/.test(candidate) && /^["“'‘(]?[A-Z]/.test(lines[1]!)) {
    return { speaker: candidate[0]!.toUpperCase() + candidate.slice(1), text: lines.slice(1).join("\n") };
  }
  return { text: lines.join("\n") };
}
