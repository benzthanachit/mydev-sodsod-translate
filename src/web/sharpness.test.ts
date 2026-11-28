import { describe, it, expect } from "vitest";
import { SharpnessTracker, sharpness } from "./sharpness";

const W = 64;
const H = 32;

function stripes(): Uint8Array {
  const g = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) g[y * W + x] = x % 4 < 2 ? 230 : 25;
  return g;
}

function blur(src: Uint8Array, passes: number): Uint8Array {
  let cur = src;
  for (let p = 0; p < passes; p++) {
    const out = new Uint8Array(cur.length);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        let s = 0, n = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const yy = y + dy, xx = x + dx;
          if (yy >= 0 && yy < H && xx >= 0 && xx < W) { s += cur[yy * W + xx]!; n++; }
        }
        out[y * W + x] = s / n;
      }
    }
    cur = out;
  }
  return cur;
}

describe("sharpness", () => {
  it("is zero for a flat picture", () => {
    expect(sharpness(new Uint8Array(W * H).fill(120), W, H)).toBe(0);
  });

  it("is higher for a crisp picture than for the same picture out of focus", () => {
    const crisp = sharpness(stripes(), W, H);
    const soft = sharpness(blur(stripes(), 1), W, H);
    const mush = sharpness(blur(stripes(), 3), W, H);
    expect(crisp).toBeGreaterThan(soft);
    expect(soft).toBeGreaterThan(mush);
  });

  it("tolerates a picture too small to measure", () => {
    expect(sharpness(new Uint8Array(4), 2, 2)).toBe(0);
  });
});

describe("SharpnessTracker", () => {
  it("rates each reading against the best seen so far", () => {
    const t = new SharpnessTracker({ smoothing: 1 });
    expect(t.push(100).percent).toBe(100);
    expect(t.push(50).percent).toBe(50);
    expect(t.push(100).percent).toBe(100);
  });

  it("smooths out single noisy readings", () => {
    const t = new SharpnessTracker({ smoothing: 0.3 });
    for (let i = 0; i < 20; i++) t.push(100);
    expect(t.push(10).percent).toBeGreaterThan(60);
  });

  it("slowly forgets an old peak, so a new scene is not judged against a lucky frame forever", () => {
    const t = new SharpnessTracker({ smoothing: 1, peakDecay: 0.9 });
    t.push(1000);
    let p = 0;
    for (let i = 0; i < 60; i++) p = t.push(100).percent;
    expect(p).toBeGreaterThan(90);
  });

  it("says 0 until it has seen something with detail", () => {
    const t = new SharpnessTracker();
    expect(t.push(0).percent).toBe(0);
  });
});
