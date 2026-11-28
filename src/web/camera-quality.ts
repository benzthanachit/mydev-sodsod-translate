export type CameraQuality = "sharp" | "balanced" | "saver";

/**
 * Camera, screen and charging are what heat a phone, not this page's own work (it samples a tiny
 * 96px image ten times a second). The camera pipeline's load scales with pixels x frame rate, so the
 * presets trade those: the text box is sampled at 10 Hz, so 15 fps loses nothing.
 */
const PRESETS: Record<CameraQuality, { width: number; height: number; fps: number; max?: number }> = {
  sharp: { width: 1920, height: 1080, fps: 24 },
  balanced: { width: 1280, height: 720, fps: 15, max: 20 },
  saver: { width: 1280, height: 720, fps: 10, max: 12 },
};

export const QUALITY_LABEL: Record<CameraQuality, string> = {
  sharp: "คมชัด (1080p) · อุ่นกว่า ใช้กับตัวหนังสือเล็กมาก",
  balanced: "สมดุล (720p, 15 เฟรม) · แนะนำ",
  saver: "ประหยัด (720p, 10 เฟรม) · เย็นที่สุด",
};

export function cameraConstraints(q: CameraQuality): MediaStreamConstraints {
  const p = PRESETS[q];
  return {
    video: {
      facingMode: { ideal: "environment" },
      width: { ideal: p.width },
      height: { ideal: p.height },
      frameRate: p.max ? { ideal: p.fps, max: p.max } : { ideal: p.fps },
    },
    audio: false,
  };
}
