export type ResultKind = "partial" | "repeat" | "new";

const normalize = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim().replace(/(…|\.\.\.)$/, "").trim();

/**
 * Was the box we just translated a repeat of the previous one, a finished version of a box that was
 * still typing out when we sent it (partial), or an ordinary new box?
 */
export function classifyResult(previousEn: string | undefined, newEn: string): ResultKind {
  if (!previousEn) return "new";
  const prev = normalize(previousEn);
  const next = normalize(newEn);
  if (prev === "" || next === "") return "new";
  if (prev === next) return "repeat";
  if (next.startsWith(prev) && next.length - prev.length >= 3) return "partial";
  return "new";
}

const MIN_STABLE_MS = 250;
const MAX_STABLE_MS = 1000;
const STEP_UP_MS = 150;
const STEP_DOWN_MS = 50;
/** Clean boxes in a row before it dares to wait less. */
const CLEAN_RUN = 10;

const MIN_SENS_PCT = 0.2;
const MAX_BASE_SENS_PCT = 1.5;
const MAX_SENS_PCT = 3;
const NOISE_MULTIPLE = 3;
const MAX_BIAS = 3;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const finite = (v: number | undefined, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);

export interface AutoTunerOptions {
  stableMs?: number;
  /** Used until enough frames have been seen to measure the camera's noise. */
  sensitivityPct?: number;
  bias?: number;
  windowSize?: number;
  minSamples?: number;
}

/**
 * Picks the two detector settings by itself.
 * - Sensitivity: 3x the camera's own frame-to-frame noise (the median, so bursts of change while
 *   text types out do not skew it), nudged up after the same box was sent twice.
 * - Wait time: grows when a box was sent while it was still typing out, and shrinks slowly after a
 *   run of clean boxes.
 */
export class AutoTuner {
  private readonly samples: number[] = [];
  private readonly windowSize: number;
  private readonly minSamples: number;
  private readonly startSens: number;
  private stableMs: number;
  private bias: number;
  private clean = 0;

  constructor(opts: AutoTunerOptions = {}) {
    this.windowSize = opts.windowSize ?? 200;
    this.minSamples = opts.minSamples ?? 40;
    this.startSens = finite(opts.sensitivityPct, 0.4);
    this.stableMs = clamp(finite(opts.stableMs, 400), MIN_STABLE_MS, MAX_STABLE_MS);
    this.bias = clamp(finite(opts.bias, 1), 1, MAX_BIAS);
  }

  /** Feed the fraction of pixels that changed since the previous camera frame. */
  observe(changedFraction: number): void {
    this.samples.push(changedFraction);
    if (this.samples.length > this.windowSize) this.samples.shift();
  }

  get state(): { stableMs: number; sensitivityPct: number } {
    return { stableMs: this.stableMs, sensitivityPct: this.sensitivity() };
  }

  private sensitivity(): number {
    if (this.samples.length < this.minSamples) return this.startSens;
    const sorted = [...this.samples].sort((a, b) => a - b);
    const noisePct = sorted[Math.floor(sorted.length / 2)]! * 100;
    const base = clamp(noisePct * NOISE_MULTIPLE, MIN_SENS_PCT, MAX_BASE_SENS_PCT);
    return clamp(base * this.bias, MIN_SENS_PCT, MAX_SENS_PCT);
  }

  /** Report a finished translation (the previous box's English and this one's) so the settings can adapt. */
  learn(previousEn: string | undefined, newEn: string): ResultKind {
    const kind = classifyResult(previousEn, newEn);
    if (kind === "partial") {
      this.stableMs = Math.min(MAX_STABLE_MS, this.stableMs + STEP_UP_MS);
      this.clean = 0;
    } else if (kind === "repeat") {
      this.bias = Math.min(MAX_BIAS, this.bias * 1.25);
      this.clean = 0;
    } else {
      this.bias = Math.max(1, this.bias * 0.95);
      this.clean += 1;
      if (this.clean >= CLEAN_RUN) {
        this.stableMs = Math.max(MIN_STABLE_MS, this.stableMs - STEP_DOWN_MS);
        this.clean = 0;
      }
    }
    return kind;
  }

  /** What to keep between visits. */
  saved(): { stableMs: number; bias: number } {
    return { stableMs: this.stableMs, bias: this.bias };
  }
}
