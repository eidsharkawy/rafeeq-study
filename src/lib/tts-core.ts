/**
 * Shared pure TTS & anti-clipping audio helpers.
 * Zero Node/DOM globals and erasable TypeScript so both Next.js and Node `--test` can import directly.
 */

export type TtsAccent = "en-US" | "en-GB" | "ar-EG";

export const EGYPTIAN_ARABIC_VOICE = "ar-EG-SalmaNeural";
export const ENGLISH_US_VOICE = "en-US-AriaNeural";
export const ENGLISH_GB_VOICE = "en-GB-SoniaNeural";

export const AUDIO_PRE_ROLL_COLD_MS = 360;
export const AUDIO_PRE_ROLL_WARM_MS = 80;
export const AUDIO_TAIL_PAD_MS = 100;
export const AUDIO_WARM_THRESHOLD_MS = 350;
export const AUDIO_KEEPALIVE_IDLE_MS = 25_000;
export const AUDIO_WAKE_AMPLITUDE = 0.00008;

const ONES = [
  "صفر",
  "واحد",
  "اتنين",
  "تلاتة",
  "اربعة",
  "خمسة",
  "ستة",
  "سبعة",
  "تمانية",
  "تسعة",
  "عشرة",
  "حداشر",
  "اتناشر",
];

const TEENS: Record<number, string> = {
  13: "تلتاشر",
  14: "اربعتاشر",
  15: "خمستاشر",
  16: "ستاشر",
  17: "سبعتاشر",
  18: "تمنتاشر",
  19: "تسعتاشر",
};

const TENS: Record<number, string> = {
  20: "عشرين",
  30: "تلاتين",
  40: "اربعين",
  50: "خمسين",
  60: "ستين",
  70: "سبعين",
  80: "تمانين",
  90: "تسعين",
};

const HUNDREDS: Record<number, string> = {
  1: "مية",
  2: "ميتين",
  3: "تلتمية",
  4: "ربعمية",
  5: "خمسمية",
  6: "ستمية",
  7: "سبعمية",
  8: "تمنمية",
  9: "تسعمية",
};

const THOUSAND_COUNTS: Record<number, string> = {
  3: "تلات آلاف",
  4: "اربع آلاف",
  5: "خمس آلاف",
  6: "ست آلاف",
  7: "سبع آلاف",
  8: "تمن آلاف",
  9: "تسع آلاف",
};

const EMOJI_RE = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}\u{2B50}\u{2B06}\u{2B07}]/gu;

export function normalizeTtsAccent(raw: string | null | undefined): TtsAccent {
  const clean = (raw || "").trim();
  if (/^ar(?:$|[-_])/i.test(clean)) return "ar-EG";
  if (/^en[-_]gb$/i.test(clean)) return "en-GB";
  return "en-US";
}

export function isSpeakableText(text: string): boolean {
  return /[A-Za-z0-9\u0621-\u063A\u0641-\u064A\u0671-\u06D3]/.test(text);
}

function below100(n: number): string {
  if (n <= 12) return ONES[n];
  if (n < 20) return TEENS[n];
  const unit = n % 10;
  const tens = n - unit;
  return unit === 0 ? TENS[tens] : `${ONES[unit]} و${TENS[tens]}`;
}

function below1000(n: number): string {
  if (n < 100) return below100(n);
  const h = Math.floor(n / 100);
  const rest = n % 100;
  return rest === 0 ? HUNDREDS[h] : `${HUNDREDS[h]} و${below100(rest)}`;
}

export function egyptianIntegerToWords(n: number): string {
  if (!Number.isInteger(n) || n < 0 || n > 9999) return String(n);
  if (n < 1000) return below1000(n);
  const thousands = Math.floor(n / 1000);
  const rest = n % 1000;
  const tWord =
    thousands === 1
      ? "ألف"
      : thousands === 2
        ? "ألفين"
        : THOUSAND_COUNTS[thousands] || `${thousands} ألف`;
  return rest === 0 ? tWord : `${tWord} و${below1000(rest)}`;
}

export function prepareEgyptianSpeechText(raw: string): string {
  const asciiDigits = raw
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(EMOJI_RE, " ");

  const withWords = asciiDigits.replace(/(?<![A-Za-z\d])\d{1,4}(?![A-Za-z\d])/g, (m) =>
    egyptianIntegerToWords(Number(m))
  );

  const normalized = withWords.replace(/\s+/g, " ").trim();
  return isSpeakableText(normalized) ? normalized : "";
}

export function edgeVoiceForAccent(accent: TtsAccent): string {
  if (accent === "ar-EG") return EGYPTIAN_ARABIC_VOICE;
  if (accent === "en-GB") return ENGLISH_GB_VOICE;
  return ENGLISH_US_VOICE;
}

export function edgeRateForAccent(accent: TtsAccent, slow: boolean): string {
  if (accent === "ar-EG") return slow ? "-28%" : "-10%";
  return slow ? "-28%" : "-5%";
}

export function buildTtsCacheKey(accent: TtsAccent, text: string, slow: boolean): string {
  if (accent === "ar-EG") {
    return `ar-eg:salma:${slow ? "slow" : "norm"}:${text}`;
  }
  return slow ? `${accent}:slow:${text.toLowerCase()}` : `${accent}:${text.toLowerCase()}`;
}

export function computePreRollMs(keepaliveWarmMs: number): number {
  return keepaliveWarmMs >= AUDIO_WARM_THRESHOLD_MS
    ? AUDIO_PRE_ROLL_WARM_MS
    : AUDIO_PRE_ROLL_COLD_MS;
}

export function padPcmChannel(
  source: Float32Array,
  sampleRate: number,
  preRollMs: number,
  tailPadMs: number,
  wakeAmplitude = AUDIO_WAKE_AMPLITUDE
): Float32Array {
  const preSamples = Math.max(0, Math.round((sampleRate * preRollMs) / 1000));
  const tailSamples = Math.max(0, Math.round((sampleRate * tailPadMs) / 1000));
  const out = new Float32Array(preSamples + source.length + tailSamples);

  if (preSamples > 0 && wakeAmplitude > 0) {
    const fadeInSamples = Math.min(preSamples, Math.max(1, Math.round((sampleRate * 10) / 1000)));
    const fadeOutSamples = Math.min(preSamples, Math.max(1, Math.round((sampleRate * 20) / 1000)));
    const twoPiFreq = 2 * Math.PI * 160;
    for (let i = 0; i < preSamples; i++) {
      let env = 1;
      if (i < fadeInSamples) {
        env *= i / fadeInSamples;
      }
      const distFromEnd = preSamples - 1 - i;
      if (distFromEnd < fadeOutSamples) {
        env *= distFromEnd / fadeOutSamples;
      }
      out[i] = Math.sin((twoPiFreq * i) / sampleRate) * wakeAmplitude * env;
    }
  }

  out.set(source, preSamples);
  return out;
}

export interface StorySpeechChunk {
  paragraphIndex: number;
  text: string;
}

/**
 * Splits story paragraphs into TTS-sized sentence chunks while preserving
 * each chunk's paragraph index so every line plays sequentially from start to end.
 */
export function splitStoryParagraphsToChunks(
  paragraphs: readonly string[],
  maxLen = 220
): StorySpeechChunk[] {
  const safeMax = Math.max(40, Math.round(maxLen));
  const result: StorySpeechChunk[] = [];

  paragraphs.forEach((rawParagraph, paragraphIndex) => {
    const clean = String(rawParagraph || "").replace(/\s+/g, " ").trim();
    if (!clean || !isSpeakableText(clean)) return;

    const sentences = clean
      .split(/(?<=[.!؟?\n])\s+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0 && isSpeakableText(s));

    let cur = "";
    const pushCur = () => {
      if (cur && isSpeakableText(cur)) {
        result.push({ paragraphIndex, text: cur });
      }
      cur = "";
    };

    for (const s of sentences) {
      if (s.length > safeMax) {
        pushCur();
        // Split long sentences on word boundaries so words are never clipped mid-syllable.
        const words = s.split(" ");
        let part = "";
        for (const w of words) {
          if (!w) continue;
          if (w.length > safeMax) {
            if (part) {
              result.push({ paragraphIndex, text: part });
              part = "";
            }
            for (let i = 0; i < w.length; i += safeMax) {
              result.push({ paragraphIndex, text: w.slice(i, i + safeMax) });
            }
            continue;
          }
          const candidate = part ? `${part} ${w}` : w;
          if (candidate.length > safeMax) {
            result.push({ paragraphIndex, text: part });
            part = w;
          } else {
            part = candidate;
          }
        }
        if (part) result.push({ paragraphIndex, text: part });
        continue;
      }

      const combined = cur ? `${cur} ${s}` : s;
      if (combined.length > safeMax) {
        pushCur();
        cur = s;
      } else {
        cur = combined;
      }
    }
    pushCur();
  });

  return result;
}
