import { describe, it, expect } from "vitest";
import { MIN_ROI_SIZE, PRESET_ROIS, dragRoi, hitTest } from "./roi-edit";
import { DEFAULT_ROI, isUsableRoi } from "./roi";

const roi = { x: 0.2, y: 0.4, w: 0.4, h: 0.3 }; // right = 0.6, bottom = 0.7
const tol = { x: 0.03, y: 0.03 };

describe("hitTest", () => {
  it("finds each corner", () => {
    expect(hitTest(roi, { x: 0.2, y: 0.4 }, tol)).toBe("nw");
    expect(hitTest(roi, { x: 0.6, y: 0.4 }, tol)).toBe("ne");
    expect(hitTest(roi, { x: 0.2, y: 0.7 }, tol)).toBe("sw");
    expect(hitTest(roi, { x: 0.6, y: 0.7 }, tol)).toBe("se");
  });

  it("is forgiving near a corner (fingers are fat)", () => {
    expect(hitTest(roi, { x: 0.215, y: 0.415 }, tol)).toBe("nw");
    expect(hitTest(roi, { x: 0.62, y: 0.72 }, tol)).toBe("se");
  });

  it("finds each edge", () => {
    expect(hitTest(roi, { x: 0.4, y: 0.4 }, tol)).toBe("n");
    expect(hitTest(roi, { x: 0.4, y: 0.7 }, tol)).toBe("s");
    expect(hitTest(roi, { x: 0.2, y: 0.55 }, tol)).toBe("w");
    expect(hitTest(roi, { x: 0.6, y: 0.55 }, tol)).toBe("e");
  });

  it("accepts a touch just outside an edge", () => {
    expect(hitTest(roi, { x: 0.62, y: 0.55 }, tol)).toBe("e");
  });

  it("does not stretch an edge zone beyond the box", () => {
    expect(hitTest(roi, { x: 0.65, y: 0.4 }, tol)).toBeNull();
  });

  it("moves when the touch is well inside", () => {
    expect(hitTest(roi, { x: 0.4, y: 0.55 }, tol)).toBe("move");
  });

  it("returns null far away so the caller can draw a new box", () => {
    expect(hitTest(roi, { x: 0.9, y: 0.1 }, tol)).toBeNull();
  });
});

describe("dragRoi", () => {
  it("moves the whole box", () => {
    const r = dragRoi(roi, "move", 0.1, -0.1);
    expect(r.x).toBeCloseTo(0.3, 10);
    expect(r.y).toBeCloseTo(0.3, 10);
    expect(r.w).toBeCloseTo(0.4, 10);
    expect(r.h).toBeCloseTo(0.3, 10);
  });

  it("keeps a moved box inside the frame", () => {
    const right = dragRoi(roi, "move", 1, 1);
    expect(right.x).toBeCloseTo(0.6, 10);
    expect(right.y).toBeCloseTo(0.7, 10);
    const left = dragRoi(roi, "move", -1, -1);
    expect(left.x).toBe(0);
    expect(left.y).toBe(0);
  });

  it("drags the east edge", () => {
    const r = dragRoi(roi, "e", 0.1, 0.5);
    expect(r.x).toBeCloseTo(0.2, 10);
    expect(r.w).toBeCloseTo(0.5, 10);
    expect(r.y).toBeCloseTo(0.4, 10); // vertical drag ignored for an edge handle
    expect(r.h).toBeCloseTo(0.3, 10);
  });

  it("drags the west edge, keeping the right side fixed", () => {
    const r = dragRoi(roi, "w", -0.1, 0);
    expect(r.x).toBeCloseTo(0.1, 10);
    expect(r.x + r.w).toBeCloseTo(0.6, 10);
  });

  it("drags the north edge, keeping the bottom fixed", () => {
    const r = dragRoi(roi, "n", 0, -0.2);
    expect(r.y).toBeCloseTo(0.2, 10);
    expect(r.y + r.h).toBeCloseTo(0.7, 10);
  });

  it("drags the south-east corner", () => {
    const r = dragRoi(roi, "se", 0.1, 0.1);
    expect(r.w).toBeCloseTo(0.5, 10);
    expect(r.h).toBeCloseTo(0.4, 10);
  });

  it("drags the north-west corner, keeping the opposite corner fixed", () => {
    const r = dragRoi(roi, "nw", 0.1, 0.1);
    expect(r.x).toBeCloseTo(0.3, 10);
    expect(r.y).toBeCloseTo(0.5, 10);
    expect(r.x + r.w).toBeCloseTo(0.6, 10);
    expect(r.y + r.h).toBeCloseTo(0.7, 10);
  });

  it("never shrinks below the minimum size", () => {
    const r = dragRoi(roi, "e", -1, 0);
    expect(r.w).toBeCloseTo(MIN_ROI_SIZE, 10);
    expect(r.x).toBeCloseTo(0.2, 10);
    const r2 = dragRoi(roi, "n", 0, 1);
    expect(r2.h).toBeCloseTo(MIN_ROI_SIZE, 10);
    expect(r2.y + r2.h).toBeCloseTo(0.7, 10);
  });

  it("never grows outside the frame", () => {
    const r = dragRoi(roi, "se", 1, 1);
    expect(r.x + r.w).toBeCloseTo(1, 10);
    expect(r.y + r.h).toBeCloseTo(1, 10);
    const r2 = dragRoi(roi, "nw", -1, -1);
    expect(r2.x).toBe(0);
    expect(r2.y).toBe(0);
  });

  it("does not mutate its input", () => {
    const copy = { ...roi };
    dragRoi(roi, "se", 0.2, 0.2);
    expect(roi).toEqual(copy);
  });
});

describe("PRESET_ROIS", () => {
  it("keeps the dialogue preset equal to the default box", () => {
    expect(PRESET_ROIS.dialogue).toEqual(DEFAULT_ROI);
  });

  it("offers a large box for quests / item details and a full-frame box", () => {
    expect(PRESET_ROIS.screen.w * PRESET_ROIS.screen.h).toBeGreaterThan(0.6);
    expect(PRESET_ROIS.full).toEqual({ x: 0, y: 0, w: 1, h: 1 });
  });

  it("only offers boxes that are usable and inside the frame", () => {
    for (const r of Object.values(PRESET_ROIS)) {
      expect(isUsableRoi(r)).toBe(true);
      expect(r.x + r.w).toBeLessThanOrEqual(1);
      expect(r.y + r.h).toBeLessThanOrEqual(1);
    }
  });
});
