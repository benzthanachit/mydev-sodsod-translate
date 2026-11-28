import type { CameraQuality } from "./camera-quality";

/** camera: whole frame. box: only the box. none: no picture at all (coolest; the camera still reads). */
export type View = "camera" | "box" | "none";
export type Contrast = "normal" | "high";

/** How the picture and subtitle look. Kept apart from the translation settings. */
export interface UiPrefs {
  /** What the picture shows: the whole camera frame, or only the box being translated. */
  view: View;
  /** Subtitle size multiplier. */
  fontScale: number;
  contrast: Contrast;
  showEnglish: boolean;
  /** A short buzz when a translation finishes, so you can keep your eyes on the game. */
  haptics: boolean;
  cameraQuality: CameraQuality;
  /** Stop the camera after this many minutes without any text (0 = never). */
  idleStopMin: number;
  /** Read text on the owner's Mac (when it is online) and send only text to the model: cheaper and quicker. */
  macOcr: boolean;
}

export const IDLE_STOP_CHOICES = [0, 5, 10, 15, 30] as const;

export const FONT_SCALE_MIN = 0.8;
export const FONT_SCALE_MAX = 2.5;

export const DEFAULT_PREFS: UiPrefs = { view: "camera", fontScale: 1, contrast: "normal", showEnglish: true, haptics: true, cameraQuality: "balanced", idleStopMin: 15, macOcr: true };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function parsePrefs(raw: string | null | undefined): UiPrefs {
  if (!raw) return { ...DEFAULT_PREFS };
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return { ...DEFAULT_PREFS };
  }
  if (typeof v !== "object" || v === null) return { ...DEFAULT_PREFS };
  const o = v as Record<string, unknown>;
  return {
    view: o.view === "camera" || o.view === "box" || o.view === "none" ? o.view : DEFAULT_PREFS.view,
    fontScale: typeof o.fontScale === "number" && Number.isFinite(o.fontScale) ? clamp(o.fontScale, FONT_SCALE_MIN, FONT_SCALE_MAX) : DEFAULT_PREFS.fontScale,
    contrast: o.contrast === "normal" || o.contrast === "high" ? o.contrast : DEFAULT_PREFS.contrast,
    showEnglish: typeof o.showEnglish === "boolean" ? o.showEnglish : DEFAULT_PREFS.showEnglish,
    haptics: typeof o.haptics === "boolean" ? o.haptics : DEFAULT_PREFS.haptics,
    cameraQuality: o.cameraQuality === "sharp" || o.cameraQuality === "balanced" || o.cameraQuality === "saver" ? o.cameraQuality : DEFAULT_PREFS.cameraQuality,
    macOcr: typeof o.macOcr === "boolean" ? o.macOcr : DEFAULT_PREFS.macOcr,
    idleStopMin: IDLE_STOP_CHOICES.some((c) => c === o.idleStopMin) ? (o.idleStopMin as number) : DEFAULT_PREFS.idleStopMin,
  };
}

export function serializePrefs(p: UiPrefs): string {
  return JSON.stringify(p);
}
