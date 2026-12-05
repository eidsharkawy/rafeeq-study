import assert from "node:assert/strict";
import test from "node:test";
import {
  ARABIC_DIGIT_STROKES,
  AR_STROKES,
  EN_LOWER_STROKES,
  EN_UPPER_STROKES,
  WESTERN_DIGIT_STROKES,
  getStrokesForGlyph,
} from "../src/lib/kg-strokes.ts";
import { ARABIC_ALPHABET_ORDER, ENGLISH_ALPHABET_ORDER, toArabicIndic } from "../src/lib/kg-engine.ts";

test("all 28 Arabic, 26 upper/lower English, and 0-9 / ٠-٩ glyphs have valid strokes", () => {
  for (const ch of ARABIC_ALPHABET_ORDER) {
    assert.ok(AR_STROKES[ch], `Missing Arabic stroke for ${ch}`);
    assert.ok(getStrokesForGlyph(ch), `getStrokesForGlyph failed for ${ch}`);
  }
  assert.ok(getStrokesForGlyph("ب\u200D"));
  assert.ok(getStrokesForGlyph("\u200Dب\u200D"));

  for (const ch of ENGLISH_ALPHABET_ORDER) {
    assert.ok(EN_UPPER_STROKES[ch], `Missing English upper stroke for ${ch}`);
    assert.ok(EN_LOWER_STROKES[ch.toLowerCase()], `Missing English lower stroke for ${ch.toLowerCase()}`);
    assert.ok(getStrokesForGlyph(ch));
    assert.ok(getStrokesForGlyph(ch.toLowerCase()));
  }

  for (let d = 0; d <= 9; d++) {
    const w = String(d);
    const a = toArabicIndic(d);
    assert.ok(WESTERN_DIGIT_STROKES[w], `Missing western digit ${w}`);
    assert.ok(ARABIC_DIGIT_STROKES[a], `Missing Arabic digit ${a}`);
    assert.ok(getStrokesForGlyph(w));
    assert.ok(getStrokesForGlyph(a));
  }
});

test("every stroke polyline has >= 2 points within 0..100 coordinates", () => {
  const maps = [
    AR_STROKES,
    EN_UPPER_STROKES,
    EN_LOWER_STROKES,
    WESTERN_DIGIT_STROKES,
    ARABIC_DIGIT_STROKES,
  ];
  for (const m of maps) {
    for (const [glyph, list] of Object.entries(m)) {
      assert.ok(list.length >= 1, `Empty stroke list for ${glyph}`);
      for (const line of list) {
        assert.ok(line.length >= 2, `Short polyline for ${glyph}`);
        for (const [x, y] of line) {
          assert.ok(x >= 0 && x <= 100 && y >= 0 && y <= 100, `Out of bounds point [${x},${y}] for ${glyph}`);
        }
      }
    }
  }
});
