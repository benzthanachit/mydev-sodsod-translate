import { selectCharacter, selectGlossary } from "../prompt-compact";
import { formatGlossary } from "../prompt";
import type { GameProfile } from "../types";
import type { EvalCase } from "./cases";

export const JUDGE_SYSTEM =
  "You are a strict evaluator of English-to-Thai game translations. Judge only what is asked and reply with JSON only, no other text.";

export interface Scores {
  accuracy: number;
  fluency: number;
  voice: number;
  glossary: number;
}

export interface JudgeResult {
  candidate: Scores;
  baseline: Scores;
  comment: string;
}

export interface JudgePromptInput {
  c: EvalCase;
  profile: GameProfile;
  /** The two translations in the order they should be shown (the caller randomises it). */
  first: string;
  second: string;
}

/** Blind A/B prompt: it never says which translation came from which system. */
export function buildJudgePrompt({ c, profile, first, second }: JudgePromptInput): string {
  const screen = c.mode === "screen";
  const parts: string[] = [`Game: ${profile.title}`, `Source (English):\n${c.source}`];

  const character = screen ? undefined : selectCharacter(profile.characters, c.speaker);
  if (character) parts.push(`Speaker: ${character.name}. Speech style: ${character.style}`);

  const glossary = formatGlossary(selectGlossary(profile.glossary, c.source), "thai");
  if (glossary) parts.push(`Glossary (the Thai should follow these):\n${glossary}`);

  if (screen) {
    parts.push(
      "This is menu, quest or item text: each source line should become one Thai line, line by line, in the same order.",
    );
  }

  parts.push(`Translation A:\n${first}`, `Translation B:\n${second}`);
  parts.push(
    [
      "Score each translation from 1 to 5 (5 = best) on:",
      "- accuracy: the meaning is preserved, nothing added or dropped",
      "- fluency: natural, easy-to-read Thai",
      "- voice: fits the speaker's personality and speech style (for menu text: concise and clear)",
      "- glossary: uses the glossary terms exactly and keeps names consistent",
      "Reply with JSON only, in exactly this shape:",
      '{"A":{"accuracy":0,"fluency":0,"voice":0,"glossary":0},"B":{"accuracy":0,"fluency":0,"voice":0,"glossary":0},"comment":"one short sentence on the main difference"}',
    ].join("\n"),
  );
  return parts.join("\n\n");
}

const KEYS = ["accuracy", "fluency", "voice", "glossary"] as const;

function toScores(v: unknown): Scores | undefined {
  if (typeof v !== "object" || v === null) return undefined;
  const o = v as Record<string, unknown>;
  const out: Partial<Scores> = {};
  for (const k of KEYS) {
    const n = o[k];
    if (typeof n !== "number" || !Number.isInteger(n) || n < 1 || n > 5) return undefined;
    out[k] = n;
  }
  return out as Scores;
}

export const LOCAL_LABEL = "โมเดลในเครื่อง";
export const BASELINE_LABEL = "Gemini";

/** The judge talks about "Translation A/B", but which is which was randomised: say who they are. */
function relabelComment(comment: string, flip: boolean): string {
  const a = flip ? BASELINE_LABEL : LOCAL_LABEL;
  const b = flip ? LOCAL_LABEL : BASELINE_LABEL;
  return comment.replace(/\bTranslation ([AB])\b/g, (_m, letter: string) => (letter === "A" ? a : b));
}

/** `flip` = the baseline was shown as A, so A belongs to the baseline and B to the candidate. */
export function parseJudgeResult(raw: string, flip: boolean): JudgeResult | undefined {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start === -1 || end <= start) return undefined;
  let json: unknown;
  try {
    json = JSON.parse(raw.slice(start, end + 1));
  } catch {
    return undefined;
  }
  if (typeof json !== "object" || json === null) return undefined;
  const o = json as Record<string, unknown>;
  const a = toScores(o.A);
  const b = toScores(o.B);
  if (!a || !b) return undefined;
  return {
    candidate: flip ? b : a,
    baseline: flip ? a : b,
    comment: typeof o.comment === "string" ? relabelComment(o.comment, flip) : "",
  };
}
