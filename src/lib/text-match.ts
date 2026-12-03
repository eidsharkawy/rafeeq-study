/** Normalize an English answer for lenient comparison (case, punctuation, extra spaces). */
export function normalizeAnswer(text: string): string {
  return text
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/[^a-z0-9' -]+/g, " ")
    .replace(/[-\s]+/g, " ")
    .trim();
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

/** 0..1 similarity between two answers after normalization. */
export function similarity(a: string, b: string): number {
  const x = normalizeAnswer(a).replace(/'/g, "");
  const y = normalizeAnswer(b).replace(/'/g, "");
  if (!x && !y) return 1;
  const longest = Math.max(x.length, y.length);
  return longest === 0 ? 0 : 1 - levenshtein(x, y) / longest;
}

/** Per-letter feedback for a typed answer against the target (same position = ok). */
export function letterDiff(typed: string, target: string): Array<{ ch: string; ok: boolean }> {
  const t = normalizeAnswer(target);
  const y = normalizeAnswer(typed);
  return t.split("").map((ch, i) => ({ ch, ok: y[i] === ch }));
}
