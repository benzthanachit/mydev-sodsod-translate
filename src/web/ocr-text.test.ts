import { describe, it, expect } from "vitest";
import { similarity, isSameBox } from "./ocr-text";

describe("similarity", () => {
  it("is 1 for the same text, ignoring case and spacing", () => {
    expect(similarity("Hello  there.", "hello there.")).toBe(1);
  });

  it("is close to 1 when OCR only wobbled on a character or two", () => {
    expect(similarity("Link... you have finally awakened.", "Link-. you have finally awakened.")).toBeGreaterThan(0.93);
  });

  it("is low for different text", () => {
    expect(similarity("Hello there, Link.", "The kingdom has waited a hundred years.")).toBeLessThan(0.5);
  });

  it("handles empty strings", () => {
    expect(similarity("", "")).toBe(1);
    expect(similarity("abc", "")).toBe(0);
  });
});

describe("isSameBox", () => {
  const a = "Link... you have finally awakened. The kingdom has\nwaited a hundred years for this day.";

  it("treats a re-read of the same box as the same, despite small OCR differences", () => {
    expect(isSameBox(a, a.replace("Link...", "Link-."))).toBe(true);
  });

  it("treats a box with extra words as a new box", () => {
    expect(isSameBox(a, a + " Rest now.")).toBe(false);
  });

  it("treats a different short line as new, even though little differs in absolute terms", () => {
    expect(isSameBox("Yes.", "No.")).toBe(false);
    expect(isSameBox("Hello.", "Hallo.")).toBe(false); // too short to forgive a wobble
  });

  it("has no previous box to be the same as at first", () => {
    expect(isSameBox(undefined, a)).toBe(false);
  });
});
