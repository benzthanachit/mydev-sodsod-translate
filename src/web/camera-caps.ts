export interface ZoomRange {
  min: number;
  max: number;
  step: number;
}

export interface CameraCaps {
  zoom?: ZoomRange;
  torch: boolean;
}

interface Capabilities {
  zoom?: { min?: number; max?: number; step?: number };
  torch?: boolean;
}

/** What this camera can do, if the browser tells us (Chrome on Android does; zoom/torch are not in the standard typings). */
export function cameraCapabilities(track: MediaStreamTrack | undefined): CameraCaps {
  const caps = (track?.getCapabilities?.() ?? {}) as Capabilities;
  const out: CameraCaps = { torch: caps.torch === true };
  const z = caps.zoom;
  if (z && typeof z.min === "number" && typeof z.max === "number" && z.max > z.min) {
    out.zoom = { min: z.min, max: z.max, step: z.step && z.step > 0 ? z.step : (z.max - z.min) / 100 };
  }
  return out;
}

export function clampZoom(value: number, range: ZoomRange): number {
  return Math.min(range.max, Math.max(range.min, value));
}
