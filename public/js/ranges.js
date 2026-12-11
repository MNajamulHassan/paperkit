/** Parse "1-3, 5, 8-" into 0-based page-index arrays, one per range. */
export function parseRanges(text, pageCount) {
  const out = [];
  for (const part of text.split(',').map(s => s.trim()).filter(Boolean)) {
    const m = part.match(/^(\d+)?\s*(-)?\s*(\d+)?$/);
    if (!m || (!m[1] && !m[3])) throw new Error(`"${part}" is not a valid page range`);
    const a = m[1] ? +m[1] : 1;
    const b = m[2] ? (m[3] ? +m[3] : pageCount) : a;
    if (a < 1 || b > pageCount || a > b) throw new Error(`Range "${part}" is outside 1–${pageCount}`);
    out.push(Array.from({ length: b - a + 1 }, (_, i) => a - 1 + i));
  }
  if (!out.length) throw new Error('Enter at least one page range');
  return out;
}
