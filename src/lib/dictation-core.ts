import { letterDiff, normalizeAnswer, similarity } from "./text-match";

/**
 * إملاء صوتي عربي وإنجليزي — pure deck/check logic (no DB, unit-tested).
 *
 * English dictation already existed (DictationGame, English words only).
 * This core adds the Arabic side from the child's own vocabulary: the
 * Arabic target is the word's Arabic meaning (cleaned to a single
 * dictatable form) or, for Arabic-subject words stored in Arabic script,
 * the word itself. Checking is spelling-strict on purpose — ة/ه, ى/ي and
 * hamza forms are exactly what Arabic dictation teaches — but a miss that
 * differs only in those letters is reported as «قريب جداً» with a hint
 * naming the difference, instead of a plain wrong.
 */

export type DictationLang = "en" | "ar" | "mixed";
export type DictationItemLang = "en" | "ar";

export interface DictationSourceWord {
  id: string;
  word: string;
  meaning_ar: string;
  emoji?: string;
  example_en?: string;
  example_ar?: string;
}

export interface DictationItem {
  word_id: string;
  lang: DictationItemLang;
  /** The exact text the child must type. */
  target: string;
  /** What is spoken aloud (same as target; kept separate for clarity). */
  speak_text: string;
  /** Hint shown on request: the other language's form. */
  hint: string;
  emoji: string;
}

const ARABIC_RE = /[\u0600-\u06FF]/;
const LATIN_RE = /[A-Za-z]/;

export function isArabicText(text: string): boolean {
  return ARABIC_RE.test(text) && !LATIN_RE.test(text);
}

export function isEnglishText(text: string): boolean {
  return /^[A-Za-z][A-Za-z\s'’-]*$/.test(text.trim());
}

/**
 * Turn a stored Arabic meaning into one dictatable target, or null when it
 * cannot be dictated fairly: takes the first alternative («يذهب / يمشي» →
 * «يذهب»), drops parenthetical notes, and rejects anything with Latin
 * letters, digits, or more than three words (a phrase-length meaning is a
 * definition, not a dictation word).
 */
export function cleanArabicTarget(raw: string): string | null {
  let text = String(raw || "").trim();
  if (!text) return null;
  text = text.split(/[/|،,;؛]/)[0].trim();
  text = text.replace(/\([^)]*\)/g, " ").replace(/\[[^\]]*\]/g, " ");
  text = text.replace(/[.!؟?:"«»_]/g, " ").replace(/\s+/g, " ").trim();
  if (!text || !isArabicText(text)) return null;
  if (/[0-9٠-٩]/.test(text)) return null;
  const words = text.split(" ").filter(Boolean);
  if (words.length === 0 || words.length > 3) return null;
  if (text.replace(/\s/g, "").length < 2) return null;
  return text;
}

/** Strip diacritics/tatweel/punctuation for comparison; spelling stays strict. */
export function normalizeArabicDictation(text: string): string {
  return String(text || "")
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[.,،؛;!?؟:"'«»()]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Lenient fold used only to detect «قريب» misses (hamza / ة / ى variants). */
function foldArabicLoose(text: string): string {
  return normalizeArabicDictation(text)
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي");
}

export interface DictationCheck {
  correct: boolean;
  /** Wrong, but only by hamza/ة/ى-type letters (Arabic) or very close (English). */
  near: boolean;
  /** Egyptian-dialect hint naming the likely slip, when near. */
  near_hint: string;
  similarity: number;
}

export function checkDictation(typed: string, target: string, lang: DictationItemLang): DictationCheck {
  if (lang === "en") {
    const correct = normalizeAnswer(typed) !== "" && normalizeAnswer(typed) === normalizeAnswer(target);
    const sim = similarity(typed, target);
    return {
      correct,
      near: !correct && sim >= 0.6,
      near_hint: !correct && sim >= 0.6 ? "قريب جداً! بص على الحروف اللي بالأحمر" : "",
      similarity: sim,
    };
  }
  const t = normalizeArabicDictation(typed);
  const targetNorm = normalizeArabicDictation(target);
  const correct = t !== "" && t === targetNorm;
  const near = !correct && t !== "" && foldArabicLoose(t) === foldArabicLoose(targetNorm);
  let nearHint = "";
  if (near) {
    if (/ة/.test(targetNorm) && /ه/.test(t)) nearHint = "قريب جداً! آخرها تاء مربوطة (ة) مش هاء (ه)";
    else if (/ى/.test(targetNorm) && /ي/.test(t)) nearHint = "قريب جداً! آخرها ألف مقصورة (ى) مش ياء (ي)";
    else if (/[أإآ]/.test(targetNorm)) nearHint = "قريب جداً! بص على الهمزة في أول الكلمة";
    else nearHint = "قريب جداً! بص على الحروف اللي بالأحمر";
  }
  const longest = Math.max(t.length, targetNorm.length);
  const sim = longest === 0 ? 0 : 1 - Math.abs(t.length - targetNorm.length) / longest;
  return { correct, near, near_hint: nearHint, similarity: near ? Math.max(sim, 0.8) : sim };
}

/**
 * Per-letter feedback. English reuses text-match.letterDiff; Arabic compares
 * the strict-normalized strings position by position (rendered RTL, so the
 * first letter sits rightmost as the child reads it).
 */
export function dictationLetterDiff(
  typed: string,
  target: string,
  lang: DictationItemLang
): Array<{ ch: string; ok: boolean }> {
  if (lang === "en") return letterDiff(typed, target);
  const t = normalizeArabicDictation(target);
  const y = normalizeArabicDictation(typed);
  return t.split("").map((ch, i) => ({ ch, ok: y[i] === ch }));
}

function englishItem(w: DictationSourceWord): DictationItem | null {
  const target = w.word.trim();
  if (!isEnglishText(target)) return null;
  return {
    word_id: w.id,
    lang: "en",
    target,
    speak_text: target,
    hint: w.meaning_ar.trim(),
    emoji: w.emoji || "📝",
  };
}

function arabicItem(w: DictationSourceWord): DictationItem | null {
  // Arabic-subject word stored in Arabic script: dictate the word itself,
  // hint with its meaning when that meaning is not the same text.
  if (isArabicText(w.word)) {
    const target = cleanArabicTarget(w.word);
    if (!target) return null;
    const hint = w.meaning_ar.trim() && w.meaning_ar.trim() !== target ? w.meaning_ar.trim() : "";
    return { word_id: w.id, lang: "ar", target, speak_text: target, hint, emoji: w.emoji || "📝" };
  }
  const target = cleanArabicTarget(w.meaning_ar);
  if (!target) return null;
  return {
    word_id: w.id,
    lang: "ar",
    target,
    speak_text: target,
    hint: w.word.trim(),
    emoji: w.emoji || "📝",
  };
}

/**
 * Build a dictation deck from the child's own words (already ordered by
 * priority by the caller: today's words / weakest first). Dedupes by
 * word+language and by identical target text. "mixed" alternates
 * English/Arabic items drawn from the same words where possible.
 */
export function buildDictationDeck(
  words: readonly DictationSourceWord[],
  lang: DictationLang,
  limit = 10
): DictationItem[] {
  const enItems: DictationItem[] = [];
  const arItems: DictationItem[] = [];
  const seen = new Set<string>();
  const push = (item: DictationItem | null, list: DictationItem[]) => {
    if (!item) return;
    const key = `${item.lang}:${item.target.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    list.push(item);
  };
  for (const w of words) {
    if (lang !== "ar") push(englishItem(w), enItems);
    if (lang !== "en") push(arabicItem(w), arItems);
  }
  if (lang === "en") return enItems.slice(0, limit);
  if (lang === "ar") return arItems.slice(0, limit);
  const out: DictationItem[] = [];
  const usedWords = new Set<string>();
  const queues: Record<DictationItemLang, DictationItem[]> = { en: [...enItems], ar: [...arItems] };
  const take = (lang: DictationItemLang): DictationItem | null => {
    const queue = queues[lang];
    if (!queue.length) return null;
    // Prefer a word not already dictated in the other language; reuse is
    // still better than breaking the alternation.
    const idx = queue.findIndex((item) => !usedWords.has(item.word_id));
    const [item] = queue.splice(idx === -1 ? 0 : idx, 1);
    usedWords.add(item.word_id);
    return item;
  };
  while (out.length < limit && (queues.en.length || queues.ar.length)) {
    const preferred: DictationItemLang = out.length % 2 === 0 ? "en" : "ar";
    const item = take(preferred) ?? take(preferred === "en" ? "ar" : "en");
    if (!item) break;
    out.push(item);
  }
  return out;
}

export function parseDictationLang(raw: string | null | undefined): DictationLang {
  return raw === "ar" || raw === "mixed" ? raw : "en";
}
