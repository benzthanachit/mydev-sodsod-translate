import { describe, it, expect } from "vitest";
import { cameraCapabilities, clampZoom } from "./camera-caps";

const track = (caps: unknown) => ({ getCapabilities: () => caps }) as unknown as MediaStreamTrack;

describe("cameraCapabilities", () => {
  it("reports zoom range and torch when the camera has them", () => {
    expect(cameraCapabilities(track({ zoom: { min: 1, max: 8, step: 0.1 }, torch: true }))).toEqual({
      zoom: { min: 1, max: 8, step: 0.1 },
      torch: true,
    });
  });

  it("leaves out what the camera lacks", () => {
    expect(cameraCapabilities(track({}))).toEqual({ torch: false });
    expect(cameraCapabilities(track({ zoom: { min: 1, max: 1, step: 0.1 } }))).toEqual({ torch: false }); // nothing to zoom
  });

  it("copes with browsers without getCapabilities", () => {
    expect(cameraCapabilities({} as MediaStreamTrack)).toEqual({ torch: false });
    expect(cameraCapabilities(undefined)).toEqual({ torch: false });
  });

  it("gives a usable step when the camera reports none", () => {
    expect(cameraCapabilities(track({ zoom: { min: 1, max: 4 } })).zoom?.step).toBeGreaterThan(0);
  });
});

describe("focus capabilities", () => {
  it("reports the focus modes and manual focus range the camera offers", () => {
    const c = cameraCapabilities(track({ focusMode: ["manual", "continuous"], focusDistance: { min: 0.1, max: 2, step: 0.05 } }));
    expect(c.focusModes).toEqual(["manual", "continuous"]);
    expect(c.focusDistance).toEqual({ min: 0.1, max: 2, step: 0.05 });
  });

  it("leaves them out when the camera cannot be told how to focus", () => {
    const c = cameraCapabilities(track({}));
    expect(c.focusModes).toBeUndefined();
    expect(c.focusDistance).toBeUndefined();
  });
});

describe("clampZoom", () => {
  it("keeps the requested zoom within the camera's range", () => {
    const z = { min: 1, max: 5, step: 0.1 };
    expect(clampZoom(3, z)).toBe(3);
    expect(clampZoom(0.2, z)).toBe(1);
    expect(clampZoom(50, z)).toBe(5);
  });
});
