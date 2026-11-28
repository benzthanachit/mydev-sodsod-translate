import { cameraConstraints, type CameraQuality } from "./camera-quality";

export type LensGuess = "ultrawide" | "main" | "tele" | "unknown";

export interface Lens {
  deviceId: string;
  label: string;
  guess: LensGuess;
  /** What to show in the list. */
  name: string;
}

const GUESS_NAME: Record<LensGuess, string> = {
  ultrawide: "มุมกว้างพิเศษ",
  main: "หลัก",
  tele: "เทเล (ซูมไกล)",
  unknown: "กล้อง",
};

function guess(label: string): LensGuess {
  if (/ultra[\s-]*wide|0\.5\s*x/i.test(label)) return "ultrawide";
  if (/tele|zoom|periscope|\b[35]x\b|10x/i.test(label)) return "tele";
  if (/wide|main|back camera|rear/i.test(label)) return "main";
  return "unknown";
}

/**
 * The rear cameras the browser lets this page use. A phone may have an ultra-wide, a main and a
 * telephoto lens, but Chrome often shows only some of them (it varies by phone), and the names
 * are the browser's own, so guess from them and always show the raw label too.
 */
export function backLenses(devices: MediaDeviceInfo[]): Lens[] {
  const cams = devices.filter((d) => d.kind === "videoinput" && d.deviceId && !/front|user|selfie/i.test(d.label));
  return cams.map((d, i) => {
    const g = guess(d.label);
    const raw = d.label || `${i + 1}`;
    return { deviceId: d.deviceId, label: d.label, guess: g, name: d.label ? `${GUESS_NAME[g]} — ${raw}` : `${GUESS_NAME[g]} ${i + 1}` };
  });
}

/** Ask for one specific camera instead of "whichever rear camera the browser prefers". */
export function lensConstraints(deviceId: string, quality: CameraQuality): MediaStreamConstraints {
  const base = cameraConstraints(quality);
  const { facingMode: _ignored, ...video } = base.video as MediaTrackConstraints;
  return { ...base, video: { ...video, deviceId: { exact: deviceId } } };
}
