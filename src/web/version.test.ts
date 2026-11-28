import { describe, it, expect } from "vitest";
import { formatVersion, isStale } from "./version";

describe("formatVersion", () => {
  it("shows the app version, when this page was built, and which server revision answered", () => {
    expect(formatVersion({ version: "0.3.0", builtAt: "2026-11-28T15:05:00Z", revision: "sodsod-translate-00023-abc" })).toBe(
      "v0.3.0 · build 28/11/2026 22:05 · เซิร์ฟเวอร์ #00023",
    );
  });

  it("leaves out what it does not know", () => {
    expect(formatVersion({ version: "0.3.0" })).toBe("v0.3.0");
    expect(formatVersion({ version: "0.3.0", builtAt: "not a date" })).toBe("v0.3.0");
    expect(formatVersion({ version: "0.3.0", revision: "local" })).toBe("v0.3.0");
  });

  it("shows the build time in Bangkok time whatever the phone's zone", () => {
    expect(formatVersion({ version: "1", builtAt: "2026-12-31T20:30:00Z" })).toContain("01/01/2027 03:30");
  });
});

describe("isStale", () => {
  it("is true when the server runs a different version than this page", () => {
    expect(isStale("0.3.0", "0.4.0")).toBe(true);
  });

  it("is false when they match, or when the server does not say", () => {
    expect(isStale("0.3.0", "0.3.0")).toBe(false);
    expect(isStale("0.3.0", undefined)).toBe(false);
    expect(isStale("0.3.0", "")).toBe(false);
  });
});
