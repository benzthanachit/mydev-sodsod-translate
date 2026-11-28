import type { Roi } from "./roi";

const EDGE_STEP = 60;
const MIN_EDGE_FRACTION = 0.12; // below this a cell is just a smooth area or a stray line
const MAX_EDGE_FRACTION = 0.85; // above this it is noise
const PAD_CELLS = 2;

/**
 * Looks for the block of fine, high-contrast detail that text makes and returns a box around the
 * biggest one (a dialogue box, a quest panel). Heuristic: it can be fooled by busy scenery, so the
 * caller should let the user undo it.
 */
export function detectTextBox(gray: Uint8Array, w: number, h: number): Roi | null {
  if (gray.length !== w * h || w < 8 || h < 8) return null;
  const cell = Math.max(2, Math.round(w / 80));
  const gw = Math.floor(w / cell);
  const gh = Math.floor(h / cell);

  // 1. Which cells hold lots of sharp edges?
  const active = new Uint8Array(gw * gh);
  for (let cy = 0; cy < gh; cy++) {
    for (let cx = 0; cx < gw; cx++) {
      let edges = 0;
      let n = 0;
      for (let y = cy * cell; y < (cy + 1) * cell; y++) {
        for (let x = cx * cell; x < (cx + 1) * cell; x++) {
          const v = gray[y * w + x]!;
          const dx = x + 1 < w ? Math.abs(gray[y * w + x + 1]! - v) : 0;
          const dy = y + 1 < h ? Math.abs(gray[(y + 1) * w + x]! - v) : 0;
          if (dx + dy > EDGE_STEP) edges++;
          n++;
        }
      }
      const f = edges / n;
      if (f >= MIN_EDGE_FRACTION && f <= MAX_EDGE_FRACTION) active[cy * gw + cx] = 1;
    }
  }

  // 2. Join letters into words and lines: a cell is "near text" if text is a couple of cells away sideways or one up/down.
  const near = new Uint8Array(gw * gh);
  for (let cy = 0; cy < gh; cy++) {
    for (let cx = 0; cx < gw; cx++) {
      if (!active[cy * gw + cx]) continue;
      for (let y = Math.max(0, cy - 1); y <= Math.min(gh - 1, cy + 1); y++) {
        for (let x = Math.max(0, cx - 2); x <= Math.min(gw - 1, cx + 2); x++) near[y * gw + x] = 1;
      }
    }
  }

  // 3. Connected groups; keep the biggest one that is shaped like text (not a thin line).
  const seen = new Uint8Array(gw * gh);
  const minActive = Math.max(8, Math.round(gw * gh * 0.004));
  let best: { count: number; x0: number; y0: number; x1: number; y1: number } | undefined;
  for (let start = 0; start < gw * gh; start++) {
    if (!near[start] || seen[start]) continue;
    const stack = [start];
    seen[start] = 1;
    let count = 0;
    let x0 = gw, y0 = gh, x1 = -1, y1 = -1;
    while (stack.length) {
      const i = stack.pop()!;
      const cx = i % gw;
      const cy = (i - cx) / gw;
      if (active[i]) {
        count++;
        x0 = Math.min(x0, cx); y0 = Math.min(y0, cy); x1 = Math.max(x1, cx); y1 = Math.max(y1, cy);
      }
      for (const [nx, ny] of [[cx - 1, cy], [cx + 1, cy], [cx, cy - 1], [cx, cy + 1]] as const) {
        if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
        const j = ny * gw + nx;
        if (near[j] && !seen[j]) {
          seen[j] = 1;
          stack.push(j);
        }
      }
    }
    if (x1 < 0) continue;
    const bw = x1 - x0 + 1;
    const bh = y1 - y0 + 1;
    const fill = count / (bw * bh);
    if (count < minActive || bh < 3 || bw < 6 || fill < 0.2) continue;
    if (!best || count > best.count) best = { count, x0, y0, x1, y1 };
  }
  if (!best) return null;

  const left = Math.max(0, best.x0 - PAD_CELLS);
  const top = Math.max(0, best.y0 - PAD_CELLS);
  const right = Math.min(gw, best.x1 + 1 + PAD_CELLS);
  const bottom = Math.min(gh, best.y1 + 1 + PAD_CELLS);
  return { x: (left * cell) / w, y: (top * cell) / h, w: ((right - left) * cell) / w, h: ((bottom - top) * cell) / h };
}
