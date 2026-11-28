import { describe, it, expect } from "vitest";
import { boxViewLayout } from "./view";

const FRAME = 16 / 9;

describe("boxViewLayout", () => {
  it("makes the picture exactly the box: wider than tall for a dialogue strip", () => {
    const l = boxViewLayout({ x: 0.1, y: 0.62, w: 0.8, h: 0.3 }, FRAME);
    expect(l.aspect).toBeCloseTo((0.8 * 16) / (0.3 * 9), 5);
    // The whole camera frame is scaled up so the box fills the window, then shifted so the box's corner lands on it.
    expect(l.video.width).toBeCloseTo(125, 5);
    expect(l.video.height).toBeCloseTo(333.3333, 3);
    expect(l.video.left).toBeCloseTo(-12.5, 5);
    expect(l.video.top).toBeCloseTo(-206.6667, 3);
  });

  it("shows the whole frame, unshifted, when the box is the whole frame", () => {
    const l = boxViewLayout({ x: 0, y: 0, w: 1, h: 1 }, FRAME);
    expect(l.aspect).toBeCloseTo(FRAME, 5);
    expect(l.video).toEqual({ width: 100, height: 100, left: 0, top: 0 });
  });

  it("does not distort: the shown pixels keep the camera's own proportions", () => {
    const roi = { x: 0.2, y: 0.3, w: 0.5, h: 0.4 };
    for (const frameAspect of [16 / 9, 9 / 16, 4 / 3]) {
      const l = boxViewLayout(roi, frameAspect);
      // window of aspect `l.aspect`; the video element is video.width% x video.height% of it
      const videoAspect = (l.aspect * l.video.width) / l.video.height;
      expect(videoAspect).toBeCloseTo(frameAspect, 5);
    }
  });

  it("copes with a degenerate box and a missing frame size", () => {
    const l = boxViewLayout({ x: 0.5, y: 0.5, w: 0, h: 0 }, FRAME);
    expect(Number.isFinite(l.aspect) && l.aspect > 0).toBe(true);
    expect(Object.values(l.video).every(Number.isFinite)).toBe(true);
    expect(boxViewLayout({ x: 0, y: 0, w: 1, h: 1 }, 0).aspect).toBeGreaterThan(0);
  });
});
