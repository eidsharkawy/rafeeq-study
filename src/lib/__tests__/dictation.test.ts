import { describe, expect, it } from "vitest";
import {
  buildDictationDeck,
  checkDictation,
  cleanArabicTarget,
  dictationLetterDiff,
  parseDictationLang,
  type DictationSourceWord,
} from "../dictation-core";

const word = (id: string, w: string, meaning: string): DictationSourceWord => ({
  id,
  word: w,
  meaning_ar: meaning,
  emoji: "📝",
});

describe("إملاء عربي — تجهيز الهدف من معنى الكلمة", () => {
  it("takes the first alternative and drops notes", () => {
    expect(cleanArabicTarget("يذهب / يمشي")).toBe("يذهب");
    expect(cleanArabicTarget("تفاحة (فاكهة)")).toBe("تفاحة");
    expect(cleanArabicTarget("كرة قدم")).toBe("كرة قدم");
  });

  it("rejects definitions, Latin, digits and one-letter targets", () => {
    expect(cleanArabicTarget("شخص يعمل في المستشفى ويساعد المرضى")).toBeNull();
    expect(cleanArabicTarget("apple تفاحة")).toBeNull();
    expect(cleanArabicTarget("")).toBeNull();
    expect(cleanArabicTarget("ب")).toBeNull();
  });
});

describe("إملاء عربي — التصحيح", () => {
  it("accepts exact spelling, ignoring diacritics and tatweel", () => {
    expect(checkDictation("مدرسة", "مدرسة", "ar").correct).toBe(true);
    expect(checkDictation("مَدْرَسَة", "مدرسة", "ar").correct).toBe(true);
    expect(checkDictation("مدرســة", "مدرسة", "ar").correct).toBe(true);
  });

  it("is strict on ة/ه and ى/ي but reports them as near with a hint", () => {
    const taa = checkDictation("مدرسه", "مدرسة", "ar");
    expect(taa.correct).toBe(false);
    expect(taa.near).toBe(true);
    expect(taa.near_hint).toContain("تاء مربوطة");
    const maqsura = checkDictation("مستشفي", "مستشفى", "ar");
    expect(maqsura.correct).toBe(false);
    expect(maqsura.near_hint).toContain("ألف مقصورة");
  });

  it("flags hamza slips as near and unrelated answers as plain wrong", () => {
    expect(checkDictation("احمد", "أحمد", "ar").near).toBe(true);
    const far = checkDictation("كتاب", "مدرسة", "ar");
    expect(far.correct).toBe(false);
    expect(far.near).toBe(false);
  });

  it("letter diff marks each Arabic letter position", () => {
    const diff = dictationLetterDiff("مدرسه", "مدرسة", "ar");
    expect(diff.map((d) => d.ch).join("")).toBe("مدرسة");
    expect(diff.filter((d) => !d.ok)).toHaveLength(1);
    expect(diff[diff.length - 1].ok).toBe(false);
  });
});

describe("إملاء إنجليزي — التصحيح", () => {
  it("keeps the existing lenient English comparison", () => {
    expect(checkDictation(" Apple ", "apple", "en").correct).toBe(true);
    expect(checkDictation("aple", "apple", "en").near).toBe(true);
    expect(checkDictation("banana", "apple", "en").correct).toBe(false);
  });
});

describe("بناء مجموعة الإملاء من كلمات الطفل", () => {
  const words = [
    word("1", "apple", "تفاحة"),
    word("2", "school", "مدرسة"),
    word("3", "go", "يذهب / يمشي"),
    word("4", "doctor", "شخص يعمل في المستشفى ويساعد المرضى"),
  ];

  it("english deck dictates the word, arabic deck dictates the cleaned meaning", () => {
    expect(buildDictationDeck(words, "en").map((i) => i.target)).toEqual(["apple", "school", "go", "doctor"]);
    const ar = buildDictationDeck(words, "ar");
    expect(ar.map((i) => i.target)).toEqual(["تفاحة", "مدرسة", "يذهب"]);
    expect(ar[0].hint).toBe("apple");
  });

  it("mixed deck alternates languages without repeating a word back-to-back", () => {
    const mixed = buildDictationDeck(words, "mixed", 6);
    expect(mixed.length).toBeGreaterThanOrEqual(4);
    for (let i = 1; i < mixed.length; i++) {
      expect(mixed[i].lang).not.toBe(mixed[i - 1].lang);
      expect(mixed[i].word_id).not.toBe(mixed[i - 1].word_id);
    }
  });

  it("dictates Arabic-subject words stored in Arabic script directly", () => {
    const deck = buildDictationDeck([word("9", "شجرة", "نبات كبير له أغصان وأوراق")], "ar");
    expect(deck).toHaveLength(1);
    expect(deck[0].target).toBe("شجرة");
  });

  it("dedupes identical targets and respects the limit", () => {
    const dup = [word("1", "apple", "تفاحة"), word("2", "apple", "تفاحة"), word("3", "banana", "موزة")];
    expect(buildDictationDeck(dup, "en")).toHaveLength(2);
    expect(buildDictationDeck(words, "en", 2)).toHaveLength(2);
  });

  it("parses the lang parameter defensively", () => {
    expect(parseDictationLang("ar")).toBe("ar");
    expect(parseDictationLang("mixed")).toBe("mixed");
    expect(parseDictationLang("xx")).toBe("en");
    expect(parseDictationLang(null)).toBe("en");
  });
});
