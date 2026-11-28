export interface ZoomRange {
  min: number;
  max: number;
  step: number;
}

export interface CameraCaps {
  zoom?: ZoomRange;
  torch: boolean;
  /** e.g. "continuous", "manual", "single-shot": only when the camera reports them. */
  focusModes?: string[];
  /** Manual focus distance range (in metres, as the browser defines it). */
  focusDistance?: ZoomRange;
}

interface Capabilities {
  zoom?: { min?: number; max?: number; step?: number };
  torch?: boolean;
  focusMode?: string[];
  focusDistance?: { min?: number; max?: number; step?: number };
}

/** What this camera can do, if the browser tells us (Chrome on Android does; zoom/torch are not in the standard typings). */
export function cameraCapabilities(track: MediaStreamTrack | undefined): CameraCaps {
  const caps = (track?.getCapabilities?.() ?? {}) as Capabilities;
  const out: CameraCaps = { torch: caps.torch === true };
  const range = (r: { min?: number; max?: number; step?: number } | undefined): ZoomRange | undefined =>
    r && typeof r.min === "number" && typeof r.max === "number" && r.max > r.min
      ? { min: r.min, max: r.max, step: r.step && r.step > 0 ? r.step : (r.max - r.min) / 100 }
      : undefined;
  const zoom = range(caps.zoom);
  if (zoom) out.zoom = zoom;
  if (Array.isArray(caps.focusMode) && caps.focusMode.length > 0) out.focusModes = caps.focusMode;
  const fd = range(caps.focusDistance);
  if (fd) out.focusDistance = fd;
  return out;
}

export function clampZoom(value: number, range: ZoomRange): number {
  return Math.min(range.max, Math.max(range.min, value));
}
