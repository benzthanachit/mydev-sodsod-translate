import type { Roi } from "./roi";

/** Percentages of the picture window, for placing the (whole) camera video inside it. */
export interface BoxViewLayout {
  /** Width / height of the picture window so that it shows exactly the box. */
  aspect: number;
  video: { width: number; height: number; left: number; top: number };
}

const MIN_BOX = 0.02;
const DEFAULT_FRAME_ASPECT = 16 / 9;

/**
 * "Only the box" view: instead of copying pixels, scale the whole camera video up so the box
 * fills the window and shift it so the box's corner sits at the window's corner. Because the window
 * has the box's own proportions, nothing is stretched.
 */
export function boxViewLayout(roi: Roi, frameAspect: number): BoxViewLayout {
  const fa = frameAspect > 0 && Number.isFinite(frameAspect) ? frameAspect : DEFAULT_FRAME_ASPECT;
  const w = Math.max(roi.w, MIN_BOX);
  const h = Math.max(roi.h, MIN_BOX);
  return {
    aspect: (w * fa) / h,
    video: { width: 100 / w, height: 100 / h, left: 0 - (roi.x / w) * 100, top: 0 - (roi.y / h) * 100 },
  };
}
