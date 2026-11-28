import { describe, it, expect } from "vitest";
import { parseModelOutput } from "./parse";

describe("parseModelOutput", () => {
  it("parses a complete SPEAKER / EN / TH block", () => {
    const raw = "SPEAKER: Impa\nEN: Welcome, Link.\nTH: ยินดีต้อนรับ ลิงก์";
    expect(parseModelOutput(raw, { final: true })).toEqual({
      speaker: "Impa",
      en: "Welcome, Link.",
      th: "ยินดีต้อนรับ ลิงก์",
      noText: false,
    });
  });

  it("treats NONE / UNKNOWN / - speakers as no speaker", () => {
    for (const s of ["NONE", "none", "UNKNOWN", "-"]) {
      const r = parseModelOutput(`SPEAKER: ${s}\nEN: Hi\nTH: สวัสดี`, { final: true });
      expect(r.speaker).toBeUndefined();
    }
  });

  it("streams partially: shows partial TH while it is still arriving", () => {
    const r = parseModelOutput("SPEAKER: Impa\nEN: Welcome.\nTH: ยินดี", { final: false });
    expect(r.th).toBe("ยินดี");
    expect(r.en).toBe("Welcome.");
    expect(r.speaker).toBe("Impa");
  });

  it("does not expose a half-typed speaker name", () => {
    const r = parseModelOutput("SPEAKER: Imp", { final: false });
    expect(r.speaker).toBeUndefined();
  });

  it("returns empty fields when nothing useful has arrived yet", () => {
    expect(parseModelOutput("", { final: false })).toEqual({
      speaker: undefined,
      en: "",
      th: "",
      noText: false,
    });
  });

  it("keeps multi-line values and trims the edges", () => {
    const raw = "SPEAKER: Zelda\nEN: Line one.\nLine two.\nTH: บรรทัดหนึ่ง\nบรรทัดสอง\n";
    const r = parseModelOutput(raw, { final: true });
    expect(r.en).toBe("Line one.\nLine two.");
    expect(r.th).toBe("บรรทัดหนึ่ง\nบรรทัดสอง");
  });

  it("detects the NO_TEXT sentinel", () => {
    const r = parseModelOutput("NO_TEXT", { final: true });
    expect(r.noText).toBe(true);
    expect(r.th).toBe("");
  });

  it("detects NO_TEXT even while it is still streaming", () => {
    expect(parseModelOutput("NO_TE", { final: false }).noText).toBe(false);
    expect(parseModelOutput("NO_TEXT\n", { final: false }).noText).toBe(true);
  });

  it("on final output with no labels, falls back to treating everything as Thai", () => {
    const r = parseModelOutput("ยินดีต้อนรับ", { final: true });
    expect(r.th).toBe("ยินดีต้อนรับ");
    expect(r.noText).toBe(false);
  });

  it("while streaming with no labels yet, does not guess", () => {
    expect(parseModelOutput("ยินดี", { final: false }).th).toBe("");
  });

  it("is case-insensitive about labels and tolerates missing speaker", () => {
    const r = parseModelOutput("en: Hello\nth: สวัสดี", { final: true });
    expect(r.en).toBe("Hello");
    expect(r.th).toBe("สวัสดี");
    expect(r.speaker).toBeUndefined();
  });
});
