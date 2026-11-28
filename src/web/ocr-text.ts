const normalize = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

function distance(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length]!;
}

/** 1 = same text (ignoring case and spacing); 0 = nothing in common. */
export function similarity(a: string, b: string): number {
  const x = normalize(a);
  const y = normalize(b);
  const longest = Math.max(x.length, y.length);
  return longest === 0 ? 1 : 1 - distance(x, y) / longest;
}

const SAME_BOX_SIMILARITY = 0.93;
/** Below this many characters one wobbled letter is a different word, not OCR noise. */
const MIN_LENGTH_FOR_FUZZY = 20;

/** Is this OCR reading the same box we already translated? (OCR wobbles by a character between frames.) */
export function isSameBox(previous: string | undefined, next: string): boolean {
  if (previous === undefined) return false;
  const x = normalize(previous);
  const y = normalize(next);
  if (x === y) return true;
  if (Math.max(x.length, y.length) < MIN_LENGTH_FOR_FUZZY) return false;
  return similarity(x, y) >= SAME_BOX_SIMILARITY;
}

const GROWTH_MIN_EXTRA = 3;
const GROWTH_PREFIX_SIMILARITY = 0.9;

/** Is `next` the earlier reading plus more text (the box is still typing out)? Forgives OCR wobble in the shared part. */
export function isGrowth(previous: string | undefined, next: string): boolean {
  if (previous === undefined) return false;
  const x = normalize(previous);
  const y = normalize(next);
  if (x.length < GROWTH_MIN_EXTRA || y.length - x.length < GROWTH_MIN_EXTRA) return false;
  return similarity(x, y.slice(0, x.length)) >= GROWTH_PREFIX_SIMILARITY;
}

const CONFIRM_SIMILARITY = 0.97;

/** Two readings agree closely enough to say the text has stopped changing (stricter than isSameBox). */
export function isConfirmed(previous: string | undefined, next: string): boolean {
  if (previous === undefined) return false;
  const x = normalize(previous);
  const y = normalize(next);
  if (x === y) return true;
  return Math.abs(x.length - y.length) <= 2 && similarity(x, y) >= CONFIRM_SIMILARITY;
}

/** Ends like a finished sentence (., !, ?, an ellipsis or a closing quote or bracket). */
export function looksComplete(text: string): boolean {
  return /[.!?…"”')\]]\s*$/.test(text.trim());
}
