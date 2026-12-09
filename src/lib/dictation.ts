import { dayKey } from "./dates";
import { getDb, getWeakWords, recordWordProgress } from "./db";
import { awardWordXp } from "./gamification";
import { childCanSeeItem } from "./learning";
import {
  buildDictationDeck,
  checkDictation,
  type DictationItem,
  type DictationLang,
  type DictationSourceWord,
} from "./dictation-core";

/**
 * إملاء صوتي عربي وإنجليزي — server side. The deck comes only from the
 * child's own words (today's words first, then weak words). Answers are
 * re-checked on the server against the stored word/meaning before any
 * progress is recorded, so the client cannot mark itself correct.
 * No new tables: progress flows through recordWordProgress like the
 * existing English dictation game.
 */

function sourceWords(childId: string): DictationSourceWord[] {
  const out: DictationSourceWord[] = [];
  const seen = new Set<string>();
  try {
    const rows = getDb()
      .prepare(
        `SELECT w.id, w.word, w.meaning_ar, w.emoji, w.example_en, w.example_ar
         FROM words_of_day wod JOIN vocab_words w ON w.id = wod.word_id
         WHERE wod.child_id = ? AND wod.day = ? ORDER BY wod.position ASC`
      )
      .all(childId, dayKey()) as unknown as DictationSourceWord[];
    for (const r of rows) {
      if (seen.has(r.id)) continue;
      seen.add(r.id);
      out.push(r);
    }
  } catch {
    /* words_of_day may not exist yet; weak words still cover the deck */
  }
  for (const w of getWeakWords(40, childId)) {
    if (seen.has(w.id)) continue;
    seen.add(w.id);
    out.push({
      id: w.id,
      word: w.word,
      meaning_ar: w.meaning_ar,
      emoji: w.emoji,
      example_en: w.example_en,
      example_ar: w.example_ar,
    });
  }
  return out;
}

export function getDictationDeck(childId: string, lang: DictationLang, limit = 10) {
  const items = buildDictationDeck(sourceWords(childId), lang, Math.min(Math.max(limit, 1), 20));
  return { lang, total: items.length, items };
}

/** Counts per language for the home card / picker, without building a deck. */
export function peekDictation(childId: string) {
  const words = sourceWords(childId);
  return {
    english: buildDictationDeck(words, "en", 20).length,
    arabic: buildDictationDeck(words, "ar", 20).length,
  };
}

export function answerDictation(
  childId: string,
  input: { wordId: string; lang: "en" | "ar"; typed: string }
) {
  const wordId = String(input.wordId || "");
  if (!wordId || !childCanSeeItem(childId, "word", wordId)) {
    return { ok: false as const, error: "غير مصرح", status: 403 };
  }
  const row = getDb()
    .prepare("SELECT id, word, meaning_ar, emoji FROM vocab_words WHERE id = ?")
    .get(wordId) as DictationSourceWord | undefined;
  if (!row) return { ok: false as const, error: "الكلمة مش موجودة", status: 404 };
  // Rebuild the expected item exactly as the deck builder would, so the
  // checked target is the cleaned dictatable form, not raw stored text.
  const item: DictationItem | undefined = buildDictationDeck([row], input.lang, 1)[0];
  if (!item) return { ok: false as const, error: "الكلمة دي ما تنفعش إملاء", status: 400 };
  const check = checkDictation(String(input.typed || ""), item.target, item.lang);
  const mode = item.lang === "ar" ? "dictation-ar" : "dictation";
  recordWordProgress(wordId, check.correct, mode, childId);
  awardWordXp(childId, wordId, check.correct, "dictation");
  return {
    ok: true as const,
    correct: check.correct,
    near: check.near,
    near_hint: check.near_hint,
    target: item.target,
  };
}
