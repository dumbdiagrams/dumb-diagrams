// Chromium's CJK fallback measured 1.02em in the standalone SVG regression.
// Leave space for platform font substitutions while keeping the Latin estimate.
const WIDE_GLYPH_WIDTH = 1.05;

export function estimateTextWidth(text: string, fontSize: number, latinWidth = 0.55): number {
  let wideGlyphs = 0;
  let regularGlyphs = 0;
  let hasSpecialGlyph = false;
  for (const character of text) {
    if (isCombiningMark(character)) {
      hasSpecialGlyph = true;
      continue;
    }
    const wide = isWideGlyph(character);
    hasSpecialGlyph ||= wide;
    if (wide) wideGlyphs++;
    else regularGlyphs++;
  }
  // Keep the exact arithmetic of the previous ASCII/Latin path so existing
  // layout goldens do not move by floating-point accumulation noise.
  return hasSpecialGlyph
    ? (wideGlyphs * WIDE_GLYPH_WIDTH + regularGlyphs * latinWidth) * fontSize
    : text.length * fontSize * latinWidth;
}

function isCombiningMark(character: string): boolean {
  return /\p{Mark}/u.test(character);
}

/** East Asian wide/full-width ranges plus emoji commonly rendered as 2 cells. */
function isWideGlyph(character: string): boolean {
  const codePoint = character.codePointAt(0) ?? 0;
  return (
    (codePoint >= 0x1100 && codePoint <= 0x115f) ||
    (codePoint >= 0x2329 && codePoint <= 0x232a) ||
    (codePoint >= 0x2e80 && codePoint <= 0x303e) ||
    (codePoint >= 0x3040 && codePoint <= 0x30ff) ||
    (codePoint >= 0x3100 && codePoint <= 0x312f) ||
    (codePoint >= 0x3130 && codePoint <= 0x318f) ||
    (codePoint >= 0x31a0 && codePoint <= 0x31bf) ||
    (codePoint >= 0x31c0 && codePoint <= 0x31ef) ||
    (codePoint >= 0x3200 && codePoint <= 0x33ff) ||
    (codePoint >= 0x3400 && codePoint <= 0x4dbf) ||
    (codePoint >= 0x4e00 && codePoint <= 0x9fff) ||
    (codePoint >= 0xa960 && codePoint <= 0xa97f) ||
    (codePoint >= 0xac00 && codePoint <= 0xd7ff) ||
    (codePoint >= 0xf900 && codePoint <= 0xfaff) ||
    (codePoint >= 0xfe10 && codePoint <= 0xfe19) ||
    (codePoint >= 0xfe30 && codePoint <= 0xfe6f) ||
    (codePoint >= 0xff00 && codePoint <= 0xff60) ||
    (codePoint >= 0xffe0 && codePoint <= 0xffe6) ||
    (codePoint >= 0x1f000 && codePoint <= 0x1faff) ||
    (codePoint >= 0x20000 && codePoint <= 0x3fffd)
  );
}
