export type Stage = "off" | "idle" | "waiting" | "sending" | "busy" | "ok" | "dup" | "error";
export type Tone = "muted" | "warn" | "busy" | "ok" | "bad";

/** One glanceable state for the status dot, so you need not read the small print while playing. */
export const STAGES: Record<Stage, { label: string; tone: Tone }> = {
  off: { label: "ปิดกล้องอยู่", tone: "muted" },
  idle: { label: "รอข้อความใหม่", tone: "muted" },
  waiting: { label: "ข้อความกำลังเปลี่ยน…", tone: "warn" },
  sending: { label: "ส่งแปล", tone: "busy" },
  busy: { label: "กำลังแปล…", tone: "busy" },
  ok: { label: "แปลแล้ว", tone: "ok" },
  dup: { label: "ซ้ำกับกล่องก่อนหน้า", tone: "warn" },
  error: { label: "ผิดพลาด", tone: "bad" },
};

export function detectorStage(action: "send" | "wait" | "idle"): Stage {
  return action === "send" ? "sending" : action === "wait" ? "waiting" : "idle";
}
