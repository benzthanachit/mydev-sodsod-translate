import { DEFAULT_ROI, type Point, type Roi } from "./roi";

/** Smallest box the user can shrink to (fraction of the frame). */
export const MIN_ROI_SIZE = 0.05;

export type Handle = "move" | "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

/** One-tap box sizes: the dialogue strip, a big panel for quests / item details, or everything. */
export const PRESET_ROIS = {
  dialogue: DEFAULT_ROI,
  screen: { x: 0.04, y: 0.06, w: 0.92, h: 0.88 },
  full: { x: 0, y: 0, w: 1, h: 1 },
} as const satisfies Record<string, Roi>;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Which part of the box is under the pointer? Corners win over edges, edges over the body.
 * `tol` is the grab tolerance as a fraction of the frame (so it can be sized for fingers).
 */
export function hitTest(roi: Roi, p: Point, tol: Point): Handle | null {
  const right = roi.x + roi.w;
  const bottom = roi.y + roi.h;
  const nearX = (x: number) => Math.abs(p.x - x) <= tol.x;
  const nearY = (y: number) => Math.abs(p.y - y) <= tol.y;
  const withinX = p.x >= roi.x && p.x <= right;
  const withinY = p.y >= roi.y && p.y <= bottom;

  if (nearY(roi.y) && nearX(roi.x)) return "nw";
  if (nearY(roi.y) && nearX(right)) return "ne";
  if (nearY(bottom) && nearX(roi.x)) return "sw";
  if (nearY(bottom) && nearX(right)) return "se";

  if (nearY(roi.y) && withinX) return "n";
  if (nearY(bottom) && withinX) return "s";
  if (nearX(roi.x) && withinY) return "w";
  if (nearX(right) && withinY) return "e";

  if (withinX && withinY) return "move";
  return null;
}

/**
 * Apply a drag of (dx, dy) (fractions of the frame) to the box as it was when the drag began.
 * The opposite side stays fixed, the box stays inside the frame and never gets tiny.
 */
export function dragRoi(start: Roi, handle: Handle, dx: number, dy: number): Roi {
  if (handle === "move") {
    return {
      x: clamp(start.x + dx, 0, 1 - start.w),
      y: clamp(start.y + dy, 0, 1 - start.h),
      w: start.w,
      h: start.h,
    };
  }

  const right = start.x + start.w;
  const bottom = start.y + start.h;
  let left = start.x;
  let top = start.y;
  let r = right;
  let b = bottom;

  if (handle.includes("w")) left = clamp(start.x + dx, 0, right - MIN_ROI_SIZE);
  if (handle.includes("e")) r = clamp(right + dx, start.x + MIN_ROI_SIZE, 1);
  if (handle.includes("n")) top = clamp(start.y + dy, 0, bottom - MIN_ROI_SIZE);
  if (handle.includes("s")) b = clamp(bottom + dy, start.y + MIN_ROI_SIZE, 1);

  return { x: left, y: top, w: r - left, h: b - top };
}
