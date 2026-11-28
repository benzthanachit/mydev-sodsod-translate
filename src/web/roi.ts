/** Region of interest as fractions (0..1) of the camera frame. */
export interface Roi {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Point {
  x: number;
  y: number;
}

/** BOTW puts its dialogue box in the lower part of the screen. */
export const DEFAULT_ROI: Roi = { x: 0.1, y: 0.62, w: 0.8, h: 0.3 };

const MIN_SIZE = 0.02;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export function normalizeRect(a: Point, b: Point): Roi {
  const x1 = clamp01(Math.min(a.x, b.x));
  const y1 = clamp01(Math.min(a.y, b.y));
  const x2 = clamp01(Math.max(a.x, b.x));
  const y2 = clamp01(Math.max(a.y, b.y));
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

export function isUsableRoi(r: Roi): boolean {
  return r.w >= MIN_SIZE && r.h >= MIN_SIZE;
}

export interface CropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

/** Normalized ROI -> integer pixel rectangle that always stays inside the frame. */
export function cropRect(frameW: number, frameH: number, roi: Roi): CropRect {
  const sx = Math.min(Math.max(0, Math.round(roi.x * frameW)), frameW - 1);
  const sy = Math.min(Math.max(0, Math.round(roi.y * frameH)), frameH - 1);
  const sw = Math.max(1, Math.min(Math.round(roi.w * frameW), frameW - sx));
  const sh = Math.max(1, Math.min(Math.round(roi.h * frameH), frameH - sy));
  return { sx, sy, sw, sh };
}

/** Output size that fits `maxWidth` while keeping the aspect ratio; never upscales. */
export function fitWidth(w: number, h: number, maxWidth: number): { width: number; height: number } {
  if (w <= maxWidth) return { width: w, height: h };
  const scale = maxWidth / w;
  return { width: maxWidth, height: Math.max(1, Math.round(h * scale)) };
}

/** Read a saved ROI back from storage, falling back to the default for anything odd. */
export function parseRoi(raw: string | null | undefined): Roi {
  if (!raw) return DEFAULT_ROI;
  try {
    const v = JSON.parse(raw) as Partial<Roi>;
    const nums = [v.x, v.y, v.w, v.h];
    if (!nums.every((n) => typeof n === "number" && Number.isFinite(n))) return DEFAULT_ROI;
    const roi = v as Roi;
    const inBounds = roi.x >= 0 && roi.y >= 0 && roi.x + roi.w <= 1.0001 && roi.y + roi.h <= 1.0001;
    return inBounds && isUsableRoi(roi) ? { x: roi.x, y: roi.y, w: roi.w, h: roi.h } : DEFAULT_ROI;
  } catch {
    return DEFAULT_ROI;
  }
}
