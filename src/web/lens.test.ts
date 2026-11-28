import { describe, it, expect } from "vitest";
import { backLenses, lensConstraints } from "./lens";

const dev = (deviceId: string, label: string, kind: MediaDeviceKind = "videoinput") => ({ deviceId, label, kind, groupId: "" }) as MediaDeviceInfo;

describe("backLenses", () => {
  it("keeps the rear cameras and drops the front one and anything that is not a camera", () => {
    const lenses = backLenses([
      dev("a", "camera2 0, facing back"),
      dev("b", "camera2 1, facing front"),
      dev("m", "Microphone", "audioinput"),
      dev("c", "camera2 2, facing back"),
    ]);
    expect(lenses.map((l) => l.deviceId)).toEqual(["a", "c"]);
  });

  it("recognises ultra-wide, main and telephoto lenses from their names", () => {
    const [u, m, t] = backLenses([dev("1", "Back Ultra Wide Camera"), dev("2", "Back Camera"), dev("3", "Back Telephoto Camera")]);
    expect([u!.guess, m!.guess, t!.guess]).toEqual(["ultrawide", "main", "tele"]);
  });

  it("gives each lens a readable Thai name, keeping the device's own label", () => {
    const [u] = backLenses([dev("1", "Back Ultra Wide Camera")]);
    expect(u!.name).toContain("มุมกว้างพิเศษ");
    expect(u!.name).toContain("Back Ultra Wide Camera");
  });

  it("copes with labels the browser hides until camera permission is granted", () => {
    const lenses = backLenses([dev("x", ""), dev("y", "")]);
    expect(lenses).toHaveLength(2);
    expect(lenses[0]!.name).toMatch(/1/);
    expect(lenses[1]!.name).toMatch(/2/);
  });

  it("is empty when there is no camera", () => {
    expect(backLenses([])).toEqual([]);
  });
});

describe("lensConstraints", () => {
  it("asks for exactly the chosen camera, at the chosen quality", () => {
    const c = lensConstraints("cam-1", "balanced");
    const v = c.video as MediaTrackConstraints;
    expect(v.deviceId).toEqual({ exact: "cam-1" });
    expect(v.facingMode).toBeUndefined(); // the device id already decides
    expect(v.width).toEqual({ ideal: 1280 });
  });
});
