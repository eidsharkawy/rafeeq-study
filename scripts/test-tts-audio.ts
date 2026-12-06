import assert from "node:assert/strict";
import test from "node:test";
import {
  AUDIO_PRE_ROLL_COLD_MS,
  AUDIO_PRE_ROLL_WARM_MS,
  AUDIO_WAKE_AMPLITUDE,
  EGYPTIAN_ARABIC_VOICE,
  buildTtsCacheKey,
  computePreRollMs,
  edgeRateForAccent,
  edgeVoiceForAccent,
  egyptianIntegerToWords,
  isSpeakableText,
  normalizeTtsAccent,
  padPcmChannel,
  prepareEgyptianSpeechText,
} from "../src/lib/tts-core.ts";

test("normalizeTtsAccent handles Arabic and English variants", () => {
  assert.equal(normalizeTtsAccent("ar-EG"), "ar-EG");
  assert.equal(normalizeTtsAccent("ar"), "ar-EG");
  assert.equal(normalizeTtsAccent("ar_SA"), "ar-EG");
  assert.equal(normalizeTtsAccent("en-GB"), "en-GB");
  assert.equal(normalizeTtsAccent("en_gb"), "en-GB");
  assert.equal(normalizeTtsAccent("en-US"), "en-US");
  assert.equal(normalizeTtsAccent(""), "en-US");
  assert.equal(normalizeTtsAccent(null), "en-US");
  assert.equal(normalizeTtsAccent(undefined), "en-US");
  assert.equal(normalizeTtsAccent("fr-FR"), "en-US");
});

test("prepareEgyptianSpeechText converts numerals to Egyptian words and preserves harakat", () => {
  assert.equal(egyptianIntegerToWords(0), "صفر");
  assert.equal(egyptianIntegerToWords(245), "ميتين وخمسة واربعين");
  assert.equal(egyptianIntegerToWords(2026), "ألفين وستة وعشرين");

  assert.equal(prepareEgyptianSpeechText("1"), "واحد");
  assert.equal(prepareEgyptianSpeechText("2"), "اتنين");
  assert.equal(prepareEgyptianSpeechText("3"), "تلاتة");
  assert.equal(prepareEgyptianSpeechText("8"), "تمانية");
  assert.equal(prepareEgyptianSpeechText("11"), "حداشر");
  assert.equal(prepareEgyptianSpeechText("12"), "اتناشر");
  assert.equal(prepareEgyptianSpeechText("٢٠"), "عشرين");
  assert.equal(prepareEgyptianSpeechText("العدد 5 🌟"), "العدد خمسة");

  assert.equal(prepareEgyptianSpeechText("أَ"), "أَ");
  assert.equal(prepareEgyptianSpeechText("أَسَد"), "أَسَد");
  assert.equal(prepareEgyptianSpeechText("بَطَّة"), "بَطَّة");

  assert.equal(prepareEgyptianSpeechText("🌟 !!!"), "");
  assert.equal(isSpeakableText("   "), false);
  assert.equal(isSpeakableText("أَسَد"), true);
});

test("buildTtsCacheKey preserves legacy English normal keys and separates Egyptian/slow keys", () => {
  assert.equal(buildTtsCacheKey("en-US", "Apple", false), "en-US:apple");
  assert.equal(buildTtsCacheKey("en-US", "Apple", true), "en-US:slow:apple");
  assert.equal(buildTtsCacheKey("en-GB", "Bus", false), "en-GB:bus");
  assert.equal(buildTtsCacheKey("ar-EG", "أَسَد", false), "ar-eg:salma:norm:أَسَد");
  assert.equal(buildTtsCacheKey("ar-EG", "أَسَد", true), "ar-eg:salma:slow:أَسَد");
});

test("edgeVoiceForAccent and edgeRateForAccent target Egyptian SalmaNeural", () => {
  assert.equal(edgeVoiceForAccent("ar-EG"), EGYPTIAN_ARABIC_VOICE);
  assert.equal(edgeVoiceForAccent("ar-EG"), "ar-EG-SalmaNeural");
  assert.equal(edgeRateForAccent("ar-EG", false), "-10%");
  assert.equal(edgeRateForAccent("ar-EG", true), "-28%");
  assert.equal(edgeRateForAccent("en-US", false), "-5%");
  assert.equal(edgeRateForAccent("en-US", true), "-28%");
});

test("computePreRollMs distinguishes cold and warm hardware keepalive states", () => {
  assert.equal(computePreRollMs(0), AUDIO_PRE_ROLL_COLD_MS);
  assert.equal(computePreRollMs(100), AUDIO_PRE_ROLL_COLD_MS);
  assert.equal(computePreRollMs(350), AUDIO_PRE_ROLL_WARM_MS);
  assert.equal(computePreRollMs(2000), AUDIO_PRE_ROLL_WARM_MS);
});

test("padPcmChannel adds sub-audible wake pre-roll, preserves audio verbatim, and adds trailing silence", () => {
  const sampleRate = 24000;
  const preRollMs = 360;
  const tailPadMs = 100;
  const source = new Float32Array([0.25, -0.5, 0.75, -0.125]);

  const padded = padPcmChannel(source, sampleRate, preRollMs, tailPadMs);
  const preSamples = Math.round((sampleRate * preRollMs) / 1000);
  const tailSamples = Math.round((sampleRate * tailPadMs) / 1000);

  assert.equal(padded.length, preSamples + source.length + tailSamples);

  for (let i = 0; i < source.length; i++) {
    assert.ok(Math.abs(padded[preSamples + i] - source[i]) < 1e-6);
  }

  let maxPreAbs = 0;
  for (let i = 0; i < preSamples; i++) {
    const abs = Math.abs(padded[i]);
    if (abs > maxPreAbs) maxPreAbs = abs;
  }
  assert.ok(maxPreAbs > 0, "pre-roll should contain sub-audible wake signal");
  assert.ok(maxPreAbs <= AUDIO_WAKE_AMPLITUDE + 1e-9);
  assert.ok(maxPreAbs <= 0.0001);
  assert.ok(Math.abs(padded[preSamples - 1]) < 1e-6, "pre-roll must taper to zero before speech");

  for (let i = preSamples + source.length; i < padded.length; i++) {
    assert.equal(padded[i], 0);
  }
});
