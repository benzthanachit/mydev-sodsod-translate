export interface ParsedOutput {
  speaker?: string;
  en: string;
  th: string;
  /** The model said the frame holds no dialogue / story text. */
  noText: boolean;
}

export interface ParseOptions {
  /** true once the model has finished; enables fallbacks for malformed output. */
  final: boolean;
}

const LABEL = /^(SPEAKER|EN|TH):[ \t]*/gim;
const NO_SPEAKER = /^(none|unknown|-|n\/a)$/i;

/**
 * Parse the model's line protocol:
 *   SPEAKER: <name|NONE>
 *   EN: <source text>
 *   TH: <thai translation>
 * (or the single word NO_TEXT). Works on partial streamed text.
 */
export function parseModelOutput(raw: string, opts: ParseOptions): ParsedOutput {
  const empty: ParsedOutput = { speaker: undefined, en: "", th: "", noText: false };

  if (/^\s*NO_TEXT(\s|$)/i.test(raw)) return { ...empty, noText: true };

  const matches = [...raw.matchAll(LABEL)];
  if (matches.length === 0) {
    return opts.final ? { ...empty, th: raw.trim() } : empty;
  }

  const result: ParsedOutput = { ...empty };
  matches.forEach((m, i) => {
    const label = (m[1] ?? "").toUpperCase();
    const start = (m.index ?? 0) + m[0].length;
    const next = matches[i + 1];
    const isLast = next === undefined;
    const segment = raw.slice(start, isLast ? undefined : next.index);

    if (label === "SPEAKER") {
      // A half-typed name ("Imp") must not flash on screen.
      if (isLast && !opts.final && !/\n$/.test(segment)) return;
      const name = segment.trim();
      result.speaker = name && !NO_SPEAKER.test(name) ? name : undefined;
    } else if (label === "EN") {
      result.en = segment.trim();
    } else if (label === "TH") {
      result.th = segment.trim();
    }
  });
  return result;
}
