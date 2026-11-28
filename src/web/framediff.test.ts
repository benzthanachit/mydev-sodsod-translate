import { describe, it, expect } from "vitest";
import { StabilityDetector, changedFraction, toGray } from "./framediff";

const frame = (n: number, fill = 0) => new Uint8Array(n).fill(fill);
/** A copy of `base` with the first `count` pixels set to `value`. */
const withChange = (base: Uint8Array, count: number, value = 255) => {
  const f = base.slice();
  f.fill(value, 0, count);
  return f;
};

describe("toGray", () => {
  it("converts RGBA to luminance", () => {
    const rgba = new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255, 255, 0, 0, 255]);
    const g = toGray(rgba);
    expect(g[0]).toBe(255);
    expect(g[1]).toBe(0);
    expect(g[2]).toBeGreaterThan(70);
    expect(g[2]).toBeLessThan(80);
  });

  it("outputs one byte per pixel", () => {
    expect(toGray(new Uint8ClampedArray(4 * 10)).length).toBe(10);
  });
});

describe("changedFraction", () => {
  it("is 0 for identical frames", () => {
    expect(changedFraction(frame(100, 50), frame(100, 50), 10)).toBe(0);
  });

  it("counts only pixels that moved more than the delta", () => {
    const a = frame(100, 100);
    const b = a.slice();
    for (let i = 0; i < 10; i++) b[i] = 200; // 10 big changes
    for (let i = 10; i < 30; i++) b[i] = 105; // 20 tiny changes (noise)
    expect(changedFraction(a, b, 24)).toBeCloseTo(0.1, 10);
  });

  it("treats frames of different size as completely changed", () => {
    expect(changedFraction(frame(10), frame(20), 10)).toBe(1);
  });
});

describe("StabilityDetector", () => {
  const make = (over = {}) =>
    new StabilityDetector({ changeThreshold: 0.01, sendThreshold: 0.03, stableMs: 300, pixelDelta: 24, ...over });
  const N = 1000;

  it("sends the first frame once it has been steady long enough", () => {
    const d = make();
    const f = frame(N, 10);
    expect(d.push(f, 0).action).toBe("wait");
    expect(d.push(f, 200).action).toBe("wait");
    expect(d.push(f, 300).action).toBe("send");
  });

  it("goes idle after sending an unchanged scene", () => {
    const d = make();
    const f = frame(N, 10);
    d.push(f, 0);
    d.push(f, 300);
    expect(d.push(f, 400).action).toBe("idle");
    expect(d.push(f, 5000).action).toBe("idle");
  });

  it("sends again after the content changes and settles", () => {
    const d = make();
    const a = frame(N, 10);
    d.push(a, 0);
    d.push(a, 300); // sent
    const b = withChange(a, 200); // 20% of pixels
    expect(d.push(b, 1000).action).toBe("wait");
    expect(d.push(b, 1200).action).toBe("wait");
    expect(d.push(b, 1300).action).toBe("send");
  });

  it("does not send while the content keeps changing (typewriter text)", () => {
    const d = make();
    const base = frame(N, 10);
    d.push(base, 0);
    d.push(base, 300); // sent
    let t = 1000;
    for (let chars = 20; chars <= 200; chars += 20) {
      t += 100;
      expect(d.push(withChange(base, chars), t).action).not.toBe("send");
    }
    const finalFrame = withChange(base, 200);
    expect(d.push(finalFrame, t + 100).action).toBe("wait");
    expect(d.push(finalFrame, t + 400).action).toBe("send");
  });

  it("ignores camera noise below the change threshold", () => {
    const d = make();
    const a = frame(N, 10);
    d.push(a, 0);
    d.push(a, 300); // sent
    const noisy = withChange(a, 5); // 0.5% < 1% threshold
    expect(d.push(noisy, 1000).action).toBe("idle");
    expect(d.push(noisy, 2000).action).toBe("idle");
  });

  it("does not resend when the settled frame is close to the last sent one", () => {
    const d = make({ changeThreshold: 0.005, sendThreshold: 0.05 });
    const a = frame(N, 10);
    d.push(a, 0);
    d.push(a, 300); // sent
    const slightly = withChange(a, 20); // 2%: above change, below send threshold
    d.push(slightly, 1000);
    expect(d.push(slightly, 1400).action).toBe("idle");
  });

  it("reset() makes the next steady frame send even if nothing changed", () => {
    const d = make();
    const a = frame(N, 10);
    d.push(a, 0);
    d.push(a, 300); // sent
    d.reset();
    d.push(a, 1000);
    expect(d.push(a, 1300).action).toBe("send");
  });

  it("reports the latest change amount for debugging", () => {
    const d = make();
    const a = frame(N, 10);
    d.push(a, 0);
    const r = d.push(withChange(a, 100), 100);
    expect(r.changed).toBeCloseTo(0.1, 10);
  });

  it("copies frames so a reused buffer cannot corrupt comparisons", () => {
    const d = make();
    const buf = frame(N, 10);
    d.push(buf, 0);
    buf.fill(200); // caller reuses the buffer for the next frame
    expect(d.push(buf, 100).changed).toBe(1);
  });
});

describe("StabilityDetector.configure", () => {
  it("changes the settings without forgetting the picture, so a pending send is not lost", () => {
    const d = new StabilityDetector({ changeThreshold: 0.01, sendThreshold: 0.02, stableMs: 1000, pixelDelta: 10 });
    const a = new Uint8Array(100).fill(0);
    const b = new Uint8Array(100).fill(200);
    d.push(a, 0);
    expect(d.push(b, 100).action).toBe("wait");
    d.configure({ stableMs: 200 });
    expect(d.push(b, 400).action).toBe("send"); // 300ms still: enough under the new setting
  });
});

describe("StabilityDetector.lastChangeAt", () => {
  it("is when the picture last changed by more than the threshold, so a slow reading can tell if it moved meanwhile", () => {
    const d = new StabilityDetector({ changeThreshold: 0.01, sendThreshold: 0.02, stableMs: 300, pixelDelta: 10 });
    const a = new Uint8Array(100).fill(0);
    const b = new Uint8Array(100).fill(200);
    d.push(a, 0);
    d.push(b, 100); // moved
    d.push(b, 200);
    d.push(b, 450);
    expect(d.lastChangeAt()).toBe(100);
    d.push(a, 500); // moved again
    expect(d.lastChangeAt()).toBe(500);
  });

  it("is zero before anything has been seen", () => {
    expect(new StabilityDetector({ changeThreshold: 0.01, sendThreshold: 0.02, stableMs: 300, pixelDelta: 10 }).lastChangeAt()).toBe(0);
  });
});

describe("StabilityDetector.rearm", () => {
  it("makes the next still moment send again, even if the picture looks like the last one sent", () => {
    const d = new StabilityDetector({ changeThreshold: 0.01, sendThreshold: 0.5, stableMs: 100, pixelDelta: 10 });
    const a = new Uint8Array(100).fill(0);
    expect(d.push(a, 0).action).toBe("wait");
    expect(d.push(a, 200).action).toBe("send");
    expect(d.push(a, 400).action).toBe("idle"); // same as what was sent
    d.rearm();
    expect(d.push(a, 500).action).toBe("send");
  });
});
