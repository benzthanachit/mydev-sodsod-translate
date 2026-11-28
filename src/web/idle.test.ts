import { describe, it, expect } from "vitest";
import { shouldAutoStop } from "./idle";

const MIN = 60_000;

describe("shouldAutoStop", () => {
  it("stops the camera once nothing has happened for the chosen time", () => {
    expect(shouldAutoStop({ lastActiveAt: 0, now: 10 * MIN, afterMin: 10 })).toBe(true);
    expect(shouldAutoStop({ lastActiveAt: 0, now: 10 * MIN + 1, afterMin: 10 })).toBe(true);
  });

  it("keeps going while there is activity", () => {
    expect(shouldAutoStop({ lastActiveAt: 0, now: 9 * MIN, afterMin: 10 })).toBe(false);
    expect(shouldAutoStop({ lastActiveAt: 8 * MIN, now: 15 * MIN, afterMin: 10 })).toBe(false);
  });

  it("never stops when switched off", () => {
    expect(shouldAutoStop({ lastActiveAt: 0, now: 999 * MIN, afterMin: 0 })).toBe(false);
  });
});
