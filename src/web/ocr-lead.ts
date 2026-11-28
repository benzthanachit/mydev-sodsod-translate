const MIN_STILL_MS = 120;

/**
 * The picture must be still for `stableMs` before we trust it. Reading it on the Mac takes about `ocrMs`,
 * during which we can also watch whether it stays still. So start the reading `ocrMs` early, and check
 * afterwards that nothing moved: the wait is the same length, but the reading no longer adds to it.
 */
export function ocrLeadStableMs(stableMs: number, ocrMs: number | undefined): number {
  if (ocrMs === undefined || !Number.isFinite(ocrMs)) return stableMs;
  return Math.min(stableMs, Math.max(MIN_STILL_MS, stableMs - ocrMs));
}

/** A running average that follows recent values (here: how long the Mac takes to read a box). */
export class Ema {
  value: number | undefined;

  constructor(private readonly alpha: number) {}

  push(x: number): void {
    if (!Number.isFinite(x)) return;
    this.value = this.value === undefined ? x : this.value + (x - this.value) * this.alpha;
  }
}
