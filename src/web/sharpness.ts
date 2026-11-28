/**
 * How sharp a picture is: the variance of its Laplacian (second derivative). A crisp picture has
 * strong edges, so the value is high; blur flattens the edges and it drops. It depends on how much
 * detail there is, so only compare readings of the same scene (see SharpnessTracker).
 */
export function sharpness(gray: Uint8Array, w: number, h: number): number {
  if (w < 3 || h < 3 || gray.length !== w * h) return 0;
  let sum = 0;
  let sumSq = 0;
  let n = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const lap = 4 * gray[i]! - gray[i - 1]! - gray[i + 1]! - gray[i - w]! - gray[i + w]!;
      sum += lap;
      sumSq += lap * lap;
      n++;
    }
  }
  const mean = sum / n;
  return sumSq / n - mean * mean;
}

export interface SharpnessTrackerOptions {
  /** 0..1: how much of each new reading to take in (lower = steadier). */
  smoothing?: number;
  /** The remembered best shrinks by this factor per reading, so it follows a change of scene. */
  peakDecay?: number;
}

/** Turns raw readings into "how close is this to the best focus seen lately", as a percentage. */
export class SharpnessTracker {
  private value = 0;
  private peak = 0;
  private primed = false;
  private readonly smoothing: number;
  private readonly peakDecay: number;

  constructor(opts: SharpnessTrackerOptions = {}) {
    this.smoothing = opts.smoothing ?? 0.3;
    this.peakDecay = opts.peakDecay ?? 0.995;
  }

  push(reading: number): { value: number; percent: number } {
    this.value = this.primed ? this.value + (reading - this.value) * this.smoothing : reading;
    this.primed = true;
    this.peak = Math.max(this.peak * this.peakDecay, this.value);
    const percent = this.peak > 0 ? Math.min(100, Math.round((this.value / this.peak) * 100)) : 0;
    return { value: this.value, percent };
  }
}
