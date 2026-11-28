import { describe, it, expect } from "vitest";
import { AutoTuner, classifyResult } from "./autotune";

const feed = (t: AutoTuner, value: number, n: number) => {
  for (let i = 0; i < n; i++) t.observe(value);
};

describe("classifyResult", () => {
  it("calls the same box again a repeat", () => {
    expect(classifyResult("Hello there, Link.", "hello  there, link.")).toBe("repeat");
  });

  it("calls the earlier box partial when the new one is that text, finished", () => {
    expect(classifyResult("Hello there, Li", "Hello there, Link. Welcome back.")).toBe("partial");
    expect(classifyResult("Hello there…", "Hello there, Link.")).toBe("partial");
  });

  it("calls anything else new, including the very first box", () => {
    expect(classifyResult(undefined, "Hello")).toBe("new");
    expect(classifyResult("Hello there.", "Goodbye now.")).toBe("new");
  });

  it("does not mistake a barely longer box for a partial one", () => {
    expect(classifyResult("Hello there", "Hello there!")).toBe("new");
  });
});

describe("AutoTuner sensitivity", () => {
  it("keeps the starting value until it has seen enough frames", () => {
    const t = new AutoTuner({ sensitivityPct: 0.4 });
    feed(t, 0.05, 10);
    expect(t.state.sensitivityPct).toBe(0.4);
  });

  it("sits well above the camera's own noise", () => {
    const t = new AutoTuner();
    feed(t, 0.002, 100); // 0.2% of pixels flicker between frames
    expect(t.state.sensitivityPct).toBeCloseTo(0.6, 1); // 3x the noise
  });

  it("stays low for a clean camera, but never so low that sensor noise counts as movement", () => {
    const t = new AutoTuner();
    feed(t, 0, 100);
    expect(t.state.sensitivityPct).toBeGreaterThanOrEqual(0.2);
    expect(t.state.sensitivityPct).toBeLessThanOrEqual(0.3);
  });

  it("is not thrown off by the bursts of change while text types out", () => {
    const t = new AutoTuner();
    for (let i = 0; i < 100; i++) t.observe(i % 5 === 0 ? 0.04 : 0.001);
    expect(t.state.sensitivityPct).toBeCloseTo(0.3, 1);
  });

  it("caps itself so a restless picture cannot make it blind to new text", () => {
    const t = new AutoTuner();
    feed(t, 0.2, 100);
    expect(t.state.sensitivityPct).toBeLessThanOrEqual(1.5);
  });

  it("follows the noise when the lighting changes", () => {
    const t = new AutoTuner({ windowSize: 60 });
    feed(t, 0.001, 60);
    const calm = t.state.sensitivityPct;
    feed(t, 0.006, 60);
    expect(t.state.sensitivityPct).toBeGreaterThan(calm * 2);
  });
});

describe("AutoTuner learning from results", () => {
  it("waits longer after sending a box that was still typing out", () => {
    const t = new AutoTuner({ stableMs: 400 });
    expect(t.learn("Hello the", "Hello there, Link.")).toBe("partial");
    expect(t.state.stableMs).toBe(550);
    t.learn("Hello the", "Hello there, Link.");
    expect(t.state.stableMs).toBe(700);
  });

  it("never waits more than a second", () => {
    const t = new AutoTuner({ stableMs: 900 });
    for (let i = 0; i < 5; i++) t.learn("Hello the", "Hello there, Link.");
    expect(t.state.stableMs).toBe(1000);
  });

  it("gets quicker again once many boxes in a row came out clean", () => {
    const t = new AutoTuner({ stableMs: 700 });
    for (let i = 0; i < 10; i++) t.learn(`Line number ${i}.`, `Line number ${i + 1}.`);
    expect(t.state.stableMs).toBe(650);
    for (let i = 0; i < 100; i++) t.learn(`Line number ${i}.`, `Line number ${i + 1}.`);
    expect(t.state.stableMs).toBe(250);
  });

  it("becomes less sensitive after the same box was sent twice, then eases back", () => {
    const t = new AutoTuner();
    feed(t, 0.002, 100);
    const base = t.state.sensitivityPct;
    expect(t.learn("Hello there.", "Hello there.")).toBe("repeat");
    const after = t.state.sensitivityPct;
    expect(after).toBeGreaterThan(base);
    for (let i = 0; i < 40; i++) t.learn(`Line ${i}.`, `Line ${i + 1}.`);
    expect(t.state.sensitivityPct).toBeCloseTo(base, 1);
  });

  it("can be restored from what it learned before", () => {
    const a = new AutoTuner({ stableMs: 400 });
    a.learn("Hello the", "Hello there, Link.");
    const b = new AutoTuner(a.saved());
    expect(b.state.stableMs).toBe(550);
  });

  it("ignores nonsense in saved data", () => {
    const t = new AutoTuner({ stableMs: Number.NaN, bias: -5 });
    expect(t.state.stableMs).toBe(400);
    expect(t.state.sensitivityPct).toBeGreaterThan(0);
  });
});
