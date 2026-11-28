import { describe, it, expect } from "vitest";
import { STAGES, detectorStage } from "./stage";

describe("detectorStage", () => {
  it("maps the frame detector's verdict to a stage", () => {
    expect(detectorStage("send")).toBe("sending");
    expect(detectorStage("wait")).toBe("waiting");
    expect(detectorStage("idle")).toBe("idle");
  });
});

describe("STAGES", () => {
  it("gives every stage a short label and a colour class", () => {
    for (const s of ["off", "idle", "waiting", "sending", "busy", "ok", "dup", "error"] as const) {
      expect(STAGES[s].label.length).toBeGreaterThan(0);
      expect(STAGES[s].tone).toMatch(/^(muted|warn|busy|ok|bad)$/);
    }
  });
});
