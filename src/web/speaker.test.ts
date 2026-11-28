import { describe, it, expect } from "vitest";
import { splitSpeaker } from "./speaker";

describe("splitSpeaker", () => {
  it("takes a short name line above the dialogue as the speaker", () => {
    expect(splitSpeaker("Impa\nLink... you have finally awakened. The kingdom has\nwaited a hundred years for this day.")).toEqual({
      speaker: "Impa",
      text: "Link... you have finally awakened. The kingdom has\nwaited a hundred years for this day.",
    });
  });

  it("accepts a two-word name and ignores a trailing colon", () => {
    expect(splitSpeaker("King Rhoam:\nWelcome, Link.")).toEqual({ speaker: "King Rhoam", text: "Welcome, Link." });
  });

  it("does not take the first line of the dialogue itself for a name", () => {
    for (const first of ["Hyah!", "Wait, Link.", "Are you ready?", "Welcome to Kakariko Village", "it was a long time ago", "Hmm..."]) {
      const r = splitSpeaker(`${first}\nThe rest of the line.`);
      expect(r.speaker, first).toBeUndefined();
      expect(r.text).toBe(`${first}\nThe rest of the line.`);
    }
  });

  it("accepts a name OCR read in lower case (it does that now and then) and capitalises it", () => {
    expect(splitSpeaker("impa\nPlace the Sheikah Slate upon the pedestal.")).toEqual({ speaker: "Impa", text: "Place the Sheikah Slate upon the pedestal." });
  });

  it("does not do so for a lower-case line that is plainly part of the dialogue", () => {
    expect(splitSpeaker("and then\nThe rest.").speaker).toBeUndefined();
    expect(splitSpeaker("well, I\nThe rest.").speaker).toBeUndefined();
    expect(splitSpeaker("impa\nand then it went on.").speaker).toBeUndefined();
  });

  it("leaves a single line alone", () => {
    expect(splitSpeaker("Impa")).toEqual({ text: "Impa" });
    expect(splitSpeaker("Welcome, Link.")).toEqual({ text: "Welcome, Link." });
  });

  it("tidies stray blank lines and spaces", () => {
    expect(splitSpeaker("  Impa \n\n Hello there.  \n")).toEqual({ speaker: "Impa", text: "Hello there." });
  });

  it("copes with empty text", () => {
    expect(splitSpeaker("")).toEqual({ text: "" });
    expect(splitSpeaker("\n  \n")).toEqual({ text: "" });
  });

  it("does not take a line with digits or symbols for a name", () => {
    expect(splitSpeaker("Lv. 3\nSome text here.").speaker).toBeUndefined();
    expect(splitSpeaker("A + B\nSome text here.").speaker).toBeUndefined();
  });
});
