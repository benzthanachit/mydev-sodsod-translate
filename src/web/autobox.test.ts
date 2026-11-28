import { describe, it, expect } from "vitest";
import { detectTextBox } from "./autobox";

const W = 160;
const H = 90;

function image(bg = 90) {
  return new Uint8Array(W * H).fill(bg);
}

/** Text-like texture: thin bright strokes on a dark patch. */
function paintText(img: Uint8Array, x0: number, y0: number, w: number, h: number) {
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      const stroke = (x % 4 < 2) !== (Math.floor(y / 3) % 2 === 0);
      img[y * W + x] = stroke ? 240 : 30;
    }
  }
}

describe("detectTextBox", () => {
  it("finds a block of text-like detail on an otherwise flat picture", () => {
    const img = image();
    paintText(img, 24, 58, 112, 22); // lower middle, like a dialogue box
    const box = detectTextBox(img, W, H)!;
    expect(box).not.toBeNull();
    // covers the text (with some margin) and does not sprawl over the rest of the frame
    expect(box.x).toBeLessThanOrEqual(24 / W);
    expect(box.y).toBeLessThanOrEqual(58 / H);
    expect(box.x + box.w).toBeGreaterThanOrEqual(136 / W);
    expect(box.y + box.h).toBeGreaterThanOrEqual(80 / H);
    expect(box.w).toBeLessThan(0.95);
    expect(box.h).toBeLessThan(0.5);
  });

  it("returns nothing for a flat picture", () => {
    expect(detectTextBox(image(), W, H)).toBeNull();
  });

  it("ignores a tiny speck of detail", () => {
    const img = image();
    paintText(img, 70, 40, 4, 4);
    expect(detectTextBox(img, W, H)).toBeNull();
  });

  it("picks the bigger of two text blocks", () => {
    const img = image();
    paintText(img, 8, 6, 28, 10); // small, top-left (e.g. a HUD label)
    paintText(img, 20, 60, 120, 22); // big dialogue box
    const box = detectTextBox(img, W, H)!;
    expect(box.y).toBeGreaterThan(0.5);
  });

  it("always stays inside the frame", () => {
    const img = image();
    paintText(img, 0, 68, 160, 22); // touching the bottom and side edges
    const box = detectTextBox(img, W, H)!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.w).toBeLessThanOrEqual(1.0001);
    expect(box.y + box.h).toBeLessThanOrEqual(1.0001);
  });
});
