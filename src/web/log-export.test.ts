import { describe, it, expect } from "vitest";
import { formatLog, type LogEntry } from "./log-export";

const entries: LogEntry[] = [
  { at: "20:01", speaker: "Revali", th: "อย่าเข้าใจผิด", en: "Do not mistake me.", mode: "dialogue" },
  { at: "20:03", th: "ภารกิจ: ตามหาเซลดา\nรางวัล: 100 รูปี", en: "Quest: Find Zelda", mode: "screen" },
];

describe("formatLog", () => {
  it("lists the conversation oldest first with speaker, Thai and English", () => {
    const text = formatLog(entries);
    expect(text).toBe(
      ["[20:01] Revali: อย่าเข้าใจผิด", "    Do not mistake me.", "", "[20:03] [ภารกิจ/ไอเทม] ภารกิจ: ตามหาเซลดา", "    รางวัล: 100 รูปี", "    Quest: Find Zelda"].join("\n"),
    );
  });

  it("can leave the English out", () => {
    expect(formatLog(entries, { english: false })).not.toContain("Quest: Find Zelda");
  });

  it("is empty for an empty log", () => {
    expect(formatLog([])).toBe("");
  });
});
