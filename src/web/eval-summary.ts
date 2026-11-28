export interface Scores {
  accuracy: number;
  fluency: number;
  voice: number;
  glossary: number;
}

export type Rating = "ok" | "meh" | "bad";

/** One scored test line, as the test sheet remembers it. */
export interface CaseResult {
  caseId: string;
  /** The human's own verdict (the judge is only a screening aid). */
  rating?: Rating;
  /** Number of hard rule violations (glossary, register, leaked English, line count). */
  violations: number;
  candidate?: Scores;
  baseline?: Scores;
  /** Seconds the on-device model took, as typed in by the tester. */
  latencyS?: number;
}

export interface Summary {
  n: number;
  rated: number;
  okRate?: number;
  okOrMehRate?: number;
  /** Share of cases with zero rule violations. */
  cleanRate?: number;
  avgViolations?: number;
  avgLatencyS?: number;
  candidate?: Scores;
  baseline?: Scores;
  /** candidate - baseline: negative means the on-device model is behind. */
  gap?: Scores;
}

const KEYS = ["accuracy", "fluency", "voice", "glossary"] as const;
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

function meanScores(list: Scores[]): Scores | undefined {
  if (list.length === 0) return undefined;
  const out = {} as Scores;
  for (const k of KEYS) out[k] = mean(list.map((s) => s[k]));
  return out;
}

export function summarize(results: CaseResult[]): Summary {
  const n = results.length;
  if (n === 0) return { n: 0, rated: 0 };

  const ratings = results.map((r) => r.rating).filter((x): x is Rating => x !== undefined);
  const latencies = results.map((r) => r.latencyS).filter((x): x is number => typeof x === "number");
  const judged = results.filter((r) => r.candidate && r.baseline);

  const candidate = meanScores(judged.map((r) => r.candidate!));
  const baseline = meanScores(judged.map((r) => r.baseline!));
  let gap: Scores | undefined;
  if (candidate && baseline) {
    gap = {} as Scores;
    for (const k of KEYS) gap[k] = candidate[k] - baseline[k];
  }

  return {
    n,
    rated: ratings.length,
    okRate: ratings.length ? ratings.filter((x) => x === "ok").length / ratings.length : undefined,
    okOrMehRate: ratings.length ? ratings.filter((x) => x !== "bad").length / ratings.length : undefined,
    cleanRate: results.filter((r) => r.violations === 0).length / n,
    avgViolations: mean(results.map((r) => r.violations)),
    avgLatencyS: latencies.length ? mean(latencies) : undefined,
    candidate,
    baseline,
    gap,
  };
}

const total = (s: Scores) => KEYS.reduce((a, k) => a + s[k], 0);

/** Case ids where the on-device model trails Gemini the most (or breaks the most hard rules). */
export function worstCases(results: CaseResult[], limit: number): string[] {
  return results
    .map((r) => ({
      id: r.caseId,
      gap: r.candidate && r.baseline ? total(r.candidate) - total(r.baseline) : 0,
      violations: r.violations,
    }))
    .filter((x) => x.gap < 0 || x.violations > 0)
    .sort((a, b) => a.gap - b.gap || b.violations - a.violations)
    .slice(0, limit)
    .map((x) => x.id);
}
