import { describe, it, expect } from "vitest";
import { cameraConstraints, QUALITY_LABEL } from "./camera-quality";

describe("cameraConstraints", () => {
  it("asks the sharp preset for full HD at a modest frame rate", () => {
    const v = cameraConstraints("sharp").video as MediaTrackConstraints;
    expect(v.width).toEqual({ ideal: 1920 });
    expect(v.height).toEqual({ ideal: 1080 });
    expect((v.frameRate as { ideal: number }).ideal).toBe(24);
  });

  it("asks the balanced preset for HD at 15 fps, which is plenty for sampling ten times a second", () => {
    const v = cameraConstraints("balanced").video as MediaTrackConstraints;
    expect(v.width).toEqual({ ideal: 1280 });
    expect(v.height).toEqual({ ideal: 720 });
    expect(v.frameRate).toEqual({ ideal: 15, max: 20 });
  });

  it("asks the saver preset for the lowest frame rate", () => {
    const v = cameraConstraints("saver").video as MediaTrackConstraints;
    expect((v.frameRate as { ideal: number }).ideal).toBe(10);
  });

  it("always uses the rear camera and no audio", () => {
    for (const q of ["sharp", "balanced", "saver"] as const) {
      const c = cameraConstraints(q);
      expect((c.video as MediaTrackConstraints).facingMode).toEqual({ ideal: "environment" });
      expect(c.audio).toBe(false);
    }
  });

  it("is cooler as it goes down: fewer pixels per second", () => {
    const load = (q: "sharp" | "balanced" | "saver") => {
      const v = cameraConstraints(q).video as { width: { ideal: number }; height: { ideal: number }; frameRate: { ideal: number } };
      return v.width.ideal * v.height.ideal * v.frameRate.ideal;
    };
    expect(load("sharp")).toBeGreaterThan(load("balanced"));
    expect(load("balanced")).toBeGreaterThan(load("saver"));
  });

  it("has a label for each preset", () => {
    for (const q of ["sharp", "balanced", "saver"] as const) expect(QUALITY_LABEL[q].length).toBeGreaterThan(3);
  });
});
