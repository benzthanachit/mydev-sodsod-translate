import { describe, it, expect } from "vitest";
import { similarity, isSameBox, isGrowth, isConfirmed, looksComplete } from "./ocr-text";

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

describe("isGrowth (the box is still typing out)", () => {
  const earlier = "Link... you have finally awakened. The kingdom";

  it("is true when the new reading is the earlier one with more text after it", () => {
    expect(isGrowth(earlier, earlier + " has waited a hundred years")).toBe(true);
  });

  it("allows for OCR wobbling on the part both readings share", () => {
    expect(isGrowth(earlier, earlier.replace("Link...", "Link-.") + " has waited")).toBe(true);
  });

  it("is false for the same text, a shorter one, or a different box", () => {
    expect(isGrowth(earlier, earlier)).toBe(false);
    expect(isGrowth(earlier + " has waited", earlier)).toBe(false);
    expect(isGrowth(earlier, "The Divine Beasts still wait for you, Link.")).toBe(false);
  });

  it("ignores a tiny addition that could be OCR noise", () => {
    expect(isGrowth("Hello there, Link", "Hello there, Link.")).toBe(false);
  });

  it("is false when there was no earlier reading", () => {
    expect(isGrowth(undefined, "Hello")).toBe(false);
  });
});

describe("isConfirmed (two readings agree)", () => {
  it("accepts the same text read twice, and a one-character wobble in a long one", () => {
    const t = "Link... you have finally awakened. The kingdom has waited a hundred years for this day.";
    expect(isConfirmed(t, t)).toBe(true);
    expect(isConfirmed(t, t.replace("Link...", "Link-."))).toBe(true);
  });

  it("does not accept text that has grown by a few words, which isSameBox would forgive", () => {
    const t = "Link... you have finally awakened. The kingdom has waited a hundred years for this day.";
    expect(isConfirmed(t, t + " Rest.")).toBe(false);
    expect(isConfirmed(t, t.slice(0, -12))).toBe(false);
  });

  it("is false with nothing to compare", () => {
    expect(isConfirmed(undefined, "x")).toBe(false);
  });
});

describe("looksComplete", () => {
  it("is true when the text ends like a finished sentence", () => {
    for (const t of ["Welcome, Link.", "Are you ready?", "Hyah!", "Wait…", 'He said "go."', "Run away!\n", "(sigh)"]) expect(looksComplete(t), t).toBe(true);
  });

  it("is false when it stops mid-sentence", () => {
    for (const t of ["Link... you have finally awakened. The kingdom", "Welcome, Li", "Well,", "and the"]) expect(looksComplete(t), t).toBe(false);
  });
});
