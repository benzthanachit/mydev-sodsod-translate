/** RGBA pixels -> one luminance byte per pixel. */
export function toGray(rgba: Uint8ClampedArray | Uint8Array): Uint8Array {
  const n = rgba.length >> 2;
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const p = i << 2;
    out[i] = (77 * rgba[p]! + 150 * rgba[p + 1]! + 29 * rgba[p + 2]!) >> 8;
  }
  return out;
}

/** Fraction (0..1) of pixels that moved by more than `pixelDelta` between two frames. */
export function changedFraction(a: Uint8Array, b: Uint8Array, pixelDelta: number): number {
  if (a.length !== b.length || a.length === 0) return 1;
  let changed = 0;
  for (let i = 0; i < a.length; i++) {
    if (Math.abs(a[i]! - b[i]!) > pixelDelta) changed++;
  }
  return changed / a.length;
}

export interface StabilityOptions {
  /** Frame-to-frame change above this means "still moving". */
  changeThreshold: number;
  /** A settled frame must differ from the last sent one by more than this to be worth sending. */
  sendThreshold: number;
  /** How long the picture must stay still before we trust it (typewriter text, camera shake). */
  stableMs: number;
  /** Per-pixel luminance difference that counts as a real change (rejects sensor noise). */
  pixelDelta: number;
}

export type StabilityAction = "send" | "wait" | "idle";

export interface StabilityResult {
  action: StabilityAction;
  /** Change vs the previous frame, for the on-screen debug readout. */
  changed: number;
}

/**
 * Decides when a still-image of the dialogue box is worth sending to the model:
 * only after it changed, then stayed still, and differs from what we last sent.
 * This is what keeps API calls (and cost) down while text types out on screen.
 */
export class StabilityDetector {
  private prev?: Uint8Array;
  private lastSent?: Uint8Array;
  private lastChangeAt_ = 0;
  private pending = false;

    private o: StabilityOptions;

  constructor(o: StabilityOptions) {
    this.o = { ...o };
  }

  /** Change settings on the fly without forgetting the picture (unlike building a new detector). */
  configure(patch: Partial<StabilityOptions>): void {
    this.o = { ...this.o, ...patch };
  }

  push(frame: Uint8Array, nowMs: number): StabilityResult {
    let changed = 0;
    if (!this.prev) {
      this.pending = true;
      this.lastChangeAt_ = nowMs;
    } else {
      changed = changedFraction(frame, this.prev, this.o.pixelDelta);
      if (changed > this.o.changeThreshold) {
        this.pending = true;
        this.lastChangeAt_ = nowMs;
      }
    }
    this.prev = frame.slice();

    if (!this.pending) return { action: "idle", changed };
    if (nowMs - this.lastChangeAt_ < this.o.stableMs) return { action: "wait", changed };

    this.pending = false;
    if (!this.lastSent || changedFraction(frame, this.lastSent, this.o.pixelDelta) > this.o.sendThreshold) {
      this.lastSent = frame.slice();
      return { action: "send", changed };
    }
    return { action: "idle", changed };
  }

  /** Treat the current picture as not yet sent: the next still moment sends it (used when a send had to be thrown away). */
  rearm(): void {
    this.pending = true;
    this.lastSent = undefined;
  }

  /** When the picture last changed by more than the threshold (0 if never). */
  lastChangeAt(): number {
    return this.lastChangeAt_;
  }

  /** Forget everything: the next steady frame is sent even if nothing changed. */
  reset(): void {
    this.prev = undefined;
    this.lastSent = undefined;
    this.pending = false;
  }
}
