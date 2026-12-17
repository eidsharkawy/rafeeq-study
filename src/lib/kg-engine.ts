// Pure deterministic KG1/KG2 engine & validator (zero Node/DB/Next imports).

export type KgLibraryId = "lib:kg1" | "lib:kg2";

export type KgTrack =
  | "ar_book"
  | "math_book"
  | "en_book"
  | "ar_letters"
  | "en_letters"
  | "numbers"
  | "ar_words"
  | "en_words"
  | "colors"
  | "shapes";

export type KgActivityKind =
  | "trace"
  | "listen_tap"
  | "harakat_tap"
  | "first_letter"
  | "picture_quiz"
  | "math_quiz"
  | "match"
  | "count_tap"
  | "build_word"
  | "memory";

export interface KgLetterForms {
  initial: string;
  medial: string;
  final: string;
}

export interface KgExtraWord {
  text: string;
  meaning_ar?: string;
  emoji: string;
}

export interface KgArLetterItem {
  id: string;
  glyph: string;
  name: string;
  word: string;
  emoji: string;
  forms?: KgLetterForms;
  harakat?: [string, string, string];
  strokes?: number[][][];
}

export interface KgEnLetterItem {
  id: string;
  upper: string;
  lower: string;
  name: string;
  word: string;
  word_position?: "start" | "end";
  meaning_ar?: string;
  emoji: string;
  extra_words?: KgExtraWord[];
  strokes: number[][][];
}

export interface KgNumberItem {
  id: string;
  n: number;
  western: string;
  arabicIndic: string;
  ar: string;
  en: string;
  emoji: string;
  strokes?: number[][][];
}

export interface KgWordItem {
  id: string;
  lang: "ar" | "en";
  text: string;
  meaning_ar?: string;
  emoji: string;
  letters: string[];
}

export interface KgColorItem {
  id: string;
  ar: string;
  en: string;
  hex: string;
}

export interface KgShapeItem {
  id: string;
  ar: string;
  en: string;
  svg: string;
}

export interface KgBookItem {
  id: string;
  word: string;
  meaning_ar: string;
  picture: string;
  emoji: string;
  phonics_letter?: string;
}

export interface KgArBookItem {
  id: string;
  word: string;
  letter: string;
  picture: string;
  emoji: string;
  haraka?: string;
  connected?: string;
  last_letter?: string;
  letters?: string[];
}

export type KgMathMode =
  | "count_pic"
  | "ten_frame"
  | "sequence"
  | "compare_groups"
  | "compare_nums"
  | "number_bond"
  | "pic_add"
  | "pic_sub"
  | "ordinal"
  | "tall_short"
  | "heavy_light"
  | "bar_chart"
  | "calendar";

export interface KgMathBarEntry {
  label: string;
  picture: string;
  value: number;
  color: string;
}

export interface KgMathBookItem {
  id: string;
  mode: KgMathMode;
  prompt: string;
  speak_text: string;
  picture?: string;
  emoji?: string;
  count?: number;
  frame_size?: 5 | 10 | 20;
  seq?: Array<number | null>;
  seq_style?: "caterpillar" | "line";
  left_count?: number;
  right_count?: number;
  left_picture?: string;
  right_picture?: string;
  left_label?: string;
  right_label?: string;
  whole?: number;
  part_a?: number;
  part_b?: number;
  missing_part?: "whole" | "a" | "b";
  ordinal_total?: number;
  ordinal_index?: number;
  heavy_side?: "left" | "right";
  tall_side?: "left" | "right";
  bars?: KgMathBarEntry[];
  badge_text?: string;
  answer: string;
  choices: string[];
  choice_pictures?: string[];
}

export type KgItem =
  | KgArLetterItem
  | KgEnLetterItem
  | KgNumberItem
  | KgWordItem
  | KgColorItem
  | KgShapeItem
  | KgBookItem
  | KgArBookItem
  | KgMathBookItem;

export interface KgUnit {
  id: string;
  library_id: KgLibraryId;
  track: KgTrack;
  title: string;
  subtitle: string;
  icon: string;
  color: string;
  sort_order: number;
  activities: KgActivityKind[];
  items: KgItem[];
}

export interface KgSeedFile {
  library_id: KgLibraryId;
  grade: "KG1" | "KG2";
  units: KgUnit[];
}

export interface KgOption {
  id: string;
  label: string;
  sublabel?: string;
  emoji?: string;
  picture?: string;
  hex?: string;
  svg?: string;
  dir?: "rtl" | "ltr";
  lang?: "ar" | "en";
}

export interface KgTraceRound {
  kind: "trace";
  id: string;
  glyph: string;
  displayLabel: string;
  hintEmoji?: string;
  hintWord?: string;
  formLabel?: string;
  lang: "ar" | "en";
  speakText: string;
  strokes?: number[][][];
  minCoverage: number;
  maxStray: number;
}

export interface KgListenTapRound {
  kind: "listen_tap" | "harakat_tap" | "first_letter";
  id: string;
  prompt: string;
  speakText: string;
  speakLang: "ar" | "en";
  visualFallback: {
    label: string;
    emoji?: string;
    hex?: string;
    svg?: string;
    word?: string;
    wordMasked?: string;
    dir?: "rtl" | "ltr";
    lang?: "ar" | "en";
  };
  answerId: string;
  options: KgOption[];
}

export interface KgMatchPair {
  id: string;
  left: KgOption;
  right: KgOption;
  speakText: string;
  speakLang: "ar" | "en";
}

export interface KgMatchRound {
  kind: "match";
  id: string;
  prompt: string;
  leftItems: KgOption[];
  rightItems: KgOption[];
  pairs: KgMatchPair[];
}

export interface KgCountTapRound {
  kind: "count_tap";
  id: string;
  prompt: string;
  n: number;
  western: string;
  arabicIndic: string;
  emoji: string;
  speakText: string;
  speakLang: "ar" | "en";
  answerId: string;
  options: KgOption[];
}

export interface KgWordTile {
  tileId: string;
  ch: string;
}

export interface KgBuildWordRound {
  kind: "build_word";
  id: string;
  prompt: string;
  text: string;
  meaningAr?: string;
  emoji: string;
  lang: "ar" | "en";
  speakText: string;
  targetLetters: string[];
  bank: KgWordTile[];
}

export interface KgMemoryCard {
  cardId: string;
  pairId: string;
  label: string;
  sublabel?: string;
  emoji?: string;
  picture?: string;
  hex?: string;
  svg?: string;
  dir?: "rtl" | "ltr";
  lang?: "ar" | "en";
  speakText: string;
  speakLang: "ar" | "en";
}

export interface KgMemoryRound {
  kind: "memory";
  id: string;
  prompt: string;
  pairsCount: number;
  cards: KgMemoryCard[];
}

export interface KgPictureQuizRound {
  kind: "picture_quiz";
  subkind:
    | "pic_to_word"
    | "word_to_pic"
    | "pic_tick_cross"
    | "pic_first_letter"
    | "pic_haraka"
    | "pic_last_letter"
    | "letter_form";
  id: string;
  prompt: string;
  speakText: string;
  speakLang: "ar" | "en";
  picture?: string;
  emoji?: string;
  shownWord?: string;
  shownMeaningAr?: string;
  maskedWord?: string;
  answerId: string;
  options: KgOption[];
}

export interface KgMathQuizRound {
  kind: "math_quiz";
  id: string;
  mode: KgMathMode;
  prompt: string;
  speakText: string;
  item: KgMathBookItem;
  answerId: string;
  options: KgOption[];
}

export type KgRound =
  | KgTraceRound
  | KgListenTapRound
  | KgPictureQuizRound
  | KgMathQuizRound
  | KgMatchRound
  | KgCountTapRound
  | KgBuildWordRound
  | KgMemoryRound;

export const KG_TRACKS: readonly KgTrack[] = [
  "ar_book",
  "math_book",
  "en_book",
  "ar_letters",
  "en_letters",
  "numbers",
  "ar_words",
  "en_words",
  "colors",
  "shapes",
] as const;

export const KG_ACTIVITIES: readonly KgActivityKind[] = [
  "trace",
  "listen_tap",
  "harakat_tap",
  "first_letter",
  "picture_quiz",
  "math_quiz",
  "match",
  "count_tap",
  "build_word",
  "memory",
] as const;

export const ARABIC_ALPHABET_ORDER = [
  "أ", "ب", "ت", "ث",
  "ج", "ح", "خ", "د",
  "ذ", "ر", "ز", "س",
  "ش", "ص", "ض", "ط",
  "ظ", "ع", "غ", "ف",
  "ق", "ك", "ل", "م",
  "ن", "ه", "و", "ي",
] as const;

export const ENGLISH_ALPHABET_ORDER = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

const HARAKA_NAMES = ["فتحة", "ضمة", "كسرة"] as const;

/** Deterministic PRNG (FNV-1a hash + xorshift32). Works identically in Node and browsers. */
export function seededRandom(seed: string): () => number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  if (h === 0) h = 1;
  return () => {
    h ^= h << 13;
    h >>>= 0;
    h ^= h >>> 17;
    h >>>= 0;
    h ^= h << 5;
    h >>>= 0;
    return h / 0x100000000;
  };
}

export function shuffle<T>(list: readonly T[], rand: () => number = Math.random): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function clampMistakes(mistakes: unknown): number {
  const n = typeof mistakes === "number" ? mistakes : Number(mistakes);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(99, Math.floor(n)));
}

export function computeStars(mistakes: number): 1 | 2 | 3 {
  const m = clampMistakes(mistakes);
  if (m <= 1) return 3;
  if (m <= 4) return 2;
  return 1;
}

export function stripTashkeel(text: string): string {
  return text.replace(/[\u064B-\u065F\u0670\u0640]/g, "");
}

const ARABIC_DIGITS = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"] as const;

export function toArabicIndic(input: number | string): string {
  return String(input).replace(/\d/g, (d) => ARABIC_DIGITS[Number(d)] ?? d);
}

export function choiceCountFor(libraryId: KgLibraryId): 3 | 4 {
  return libraryId === "lib:kg1" ? 3 : 4;
}

/** First math-book unit of the library: the home of picture addition/subtraction practice. */
export function kgArithmeticUnitId(libraryId: KgLibraryId): string {
  return libraryId === "lib:kg1" ? "kg1-mth-01" : "kg2-mth-01";
}

/** Deep link that opens picture addition/subtraction practice immediately. */
export function kgArithmeticHref(libraryId: KgLibraryId): string {
  return `/kg/${kgArithmeticUnitId(libraryId)}?practice=arithmetic`;
}

function roundLimitFor(libraryId: KgLibraryId): number {
  return libraryId === "lib:kg1" ? 5 : 6;
}

function isKg1(libraryId: KgLibraryId): boolean {
  return libraryId === "lib:kg1";
}

function pickUniqueOptions(
  target: KgOption,
  pool: KgOption[],
  desiredCount: number,
  rand: () => number
): KgOption[] {
  const seenIds = new Set<string>([target.id]);
  const seenKeys = new Set<string>([`${target.label}::${target.emoji || ""}::${target.hex || ""}`]);
  const seenPics = new Set<string>(target.picture ? [target.picture] : []);
  const chosen: KgOption[] = [target];
  for (const cand of shuffle(pool, rand)) {
    if (chosen.length >= desiredCount) break;
    const key = `${cand.label}::${cand.emoji || ""}::${cand.hex || ""}`;
    if (seenIds.has(cand.id) || seenKeys.has(key)) continue;
    if (cand.picture && seenPics.has(cand.picture)) continue;
    seenIds.add(cand.id);
    seenKeys.add(key);
    if (cand.picture) seenPics.add(cand.picture);
    chosen.push(cand);
  }
  return shuffle(chosen, rand);
}

function maskFirstLetter(word: string): string {
  const chars = Array.from(word);
  if (chars.length <= 1) return "_";
  let idx = 1;
  while (idx < chars.length && /[\u064B-\u065F\u0670\u0640]/.test(chars[idx])) {
    idx += 1;
  }
  return "_" + chars.slice(idx).join("");
}

function maskLastLetter(word: string): string {
  const chars = Array.from(word);
  let i = chars.length - 1;
  while (i >= 0 && /[\u064B-\u065F\u0670\u0640]/.test(chars[i])) {
    i -= 1;
  }
  if (i <= 0) return "_";
  return chars.slice(0, i).join("") + "_";
}

function buildDigitStrokeLookup(unit: KgUnit, neighbors: readonly KgUnit[]): Map<string, number[][][]> {
  const map = new Map<string, number[][][]>();
  for (const u of [unit, ...neighbors]) {
    if (u.track !== "numbers") continue;
    for (const raw of u.items) {
      const item = raw as KgNumberItem;
      if (item.n >= 0 && item.n <= 9 && Array.isArray(item.strokes) && item.strokes.length > 0) {
        map.set(String(item.n), item.strokes);
      }
    }
  }
  return map;
}

function makeTraceRounds(unit: KgUnit, neighbors: readonly KgUnit[]): KgTraceRound[] {
  const isOne = isKg1(unit.library_id);
  const minCoverage = isOne ? 0.7 : 0.8;
  const maxStray = 0.35;
  const rounds: KgTraceRound[] = [];

  if (unit.track === "ar_letters") {
    for (const raw of unit.items) {
      const item = raw as KgArLetterItem;
      rounds.push({
        kind: "trace",
        id: `${item.id}-iso`,
        glyph: item.glyph,
        displayLabel: `${item.name} — منفرد`,
        hintEmoji: item.emoji,
        hintWord: item.word,
        lang: "ar",
        speakText: `${item.name}، ${item.word}`,
        strokes: item.strokes,
        minCoverage,
        maxStray,
      });
      if (!isOne && item.forms) {
        const formsSpec: Array<{ key: keyof KgLetterForms; label: string; glyph: string }> = [
          { key: "initial", label: "أول الكلمة", glyph: `${item.glyph}\u200D` },
          { key: "medial", label: "وسط الكلمة", glyph: `\u200D${item.glyph}\u200D` },
          { key: "final", label: "آخر الكلمة", glyph: `\u200D${item.glyph}` },
        ];
        for (const f of formsSpec) {
          rounds.push({
            kind: "trace",
            id: `${item.id}-${f.key}`,
            glyph: f.glyph,
            displayLabel: `${item.name} (${f.label})`,
            hintEmoji: item.emoji,
            hintWord: item.word,
            formLabel: f.label,
            lang: "ar",
            speakText: item.name,
            minCoverage,
            maxStray,
          });
        }
      }
    }
    return rounds;
  }

  if (unit.track === "en_letters") {
    for (const raw of unit.items) {
      const item = raw as KgEnLetterItem;
      const isEnd = item.upper === "X" || item.word_position === "end";
      const hintWord = isEnd ? `${item.word} (ينتهي بحرف ${item.upper})` : item.word;
      const speakText = isEnd ? `${item.name}, ${item.word} ends with ${item.upper}` : item.name;
      rounds.push({
        kind: "trace",
        id: `${item.id}-upper`,
        glyph: item.upper,
        displayLabel: `Capital ${item.upper}`,
        hintEmoji: item.emoji,
        hintWord,
        lang: "en",
        speakText,
        strokes: item.strokes,
        minCoverage,
        maxStray,
      });
      rounds.push({
        kind: "trace",
        id: `${item.id}-lower`,
        glyph: item.lower,
        displayLabel: `Small ${item.lower}`,
        hintEmoji: item.emoji,
        hintWord,
        lang: "en",
        speakText,
        minCoverage,
        maxStray,
      });
    }
    return rounds;
  }

  if (unit.track === "numbers") {
    const strokeLookup = buildDigitStrokeLookup(unit, neighbors);
    for (const raw of unit.items) {
      const item = raw as KgNumberItem;
      const wChars = Array.from(item.western);
      wChars.forEach((ch, idx) => {
        rounds.push({
          kind: "trace",
          id: `${item.id}-w-${idx}`,
          glyph: ch,
          displayLabel:
            wChars.length > 1 ? `${item.ar} (${idx === 0 ? "الرقم الأول" : "الرقم الثاني"})` : item.ar,
          hintEmoji: item.emoji,
          hintWord: item.ar,
          lang: "ar",
          speakText: item.ar,
          strokes: strokeLookup.get(ch) ?? (wChars.length === 1 ? item.strokes : undefined),
          minCoverage,
          maxStray,
        });
      });

      const aChars = Array.from(item.arabicIndic);
      aChars.forEach((ch, idx) => {
        rounds.push({
          kind: "trace",
          id: `${item.id}-a-${idx}`,
          glyph: ch,
          displayLabel: `${item.ar} (بالعربي)`,
          hintEmoji: item.emoji,
          hintWord: item.ar,
          lang: "ar",
          speakText: item.ar,
          minCoverage,
          maxStray,
        });
      });
    }
    return rounds;
  }

  return rounds;
}

function itemToOption(track: KgTrack, raw: KgItem): KgOption {
  if (track === "ar_letters") {
    const it = raw as KgArLetterItem;
    return { id: it.id, label: it.glyph, sublabel: it.name, lang: "ar", dir: "rtl" };
  }
  if (track === "en_letters") {
    const it = raw as KgEnLetterItem;
    return { id: it.id, label: `${it.upper} ${it.lower}`, lang: "en", dir: "ltr" };
  }
  if (track === "numbers") {
    const it = raw as KgNumberItem;
    return { id: it.id, label: it.western, sublabel: it.arabicIndic, dir: "ltr" };
  }
  if (track === "ar_words" || track === "en_words") {
    const it = raw as KgWordItem;
    return {
      id: it.id,
      label: it.text,
      sublabel: it.meaning_ar,
      emoji: it.emoji,
      picture: it.text,
      lang: it.lang,
      dir: it.lang === "en" ? "ltr" : "rtl",
    };
  }
  if (track === "en_book") {
    const it = raw as KgBookItem;
    return {
      id: it.id,
      label: it.word,
      sublabel: it.meaning_ar,
      emoji: it.emoji,
      picture: it.picture,
      lang: "en",
      dir: "ltr",
    };
  }
  if (track === "ar_book") {
    const it = raw as KgArBookItem;
    return {
      id: it.id,
      label: it.word,
      emoji: it.emoji,
      picture: it.picture,
      lang: "ar",
      dir: "rtl",
    };
  }
  if (track === "colors") {
    const it = raw as KgColorItem;
    return { id: it.id, label: it.ar, sublabel: it.en, hex: it.hex };
  }
  const it = raw as KgShapeItem;
  return { id: it.id, label: it.ar, sublabel: it.en, svg: it.svg };
}

function makeListenTapRounds(
  unit: KgUnit,
  neighbors: readonly KgUnit[],
  rand: () => number
): KgListenTapRound[] {
  const count = choiceCountFor(unit.library_id);
  const limit = roundLimitFor(unit.library_id);
  const poolItems: KgItem[] = [...unit.items];
  if (!isKg1(unit.library_id)) {
    for (const n of neighbors) {
      if (n.track === unit.track && n.id !== unit.id) {
        poolItems.push(...n.items);
      }
    }
  }
  const poolOpts = poolItems.map((it) => itemToOption(unit.track, it));
  const targets = shuffle(unit.items, rand).slice(0, limit);

  return targets.map((raw) => {
    const ans = itemToOption(unit.track, raw);
    const options = pickUniqueOptions(ans, poolOpts, Math.min(count, poolOpts.length), rand);

    if (unit.track === "ar_letters") {
      const it = raw as KgArLetterItem;
      return {
        kind: "listen_tap",
        id: `lt-${it.id}`,
        prompt: "اسمع الحرف واضغط عليه",
        speakText: `${it.name}، ${it.word}`,
        speakLang: "ar",
        visualFallback: { label: it.glyph, emoji: it.emoji, dir: "rtl", lang: "ar" },
        answerId: ans.id,
        options,
      };
    }
    if (unit.track === "en_letters") {
      const it = raw as KgEnLetterItem;
      const isEnd = it.upper === "X" || it.word_position === "end";
      return {
        kind: "listen_tap",
        id: `lt-${it.id}`,
        prompt: "اسمع الحرف الإنجليزي واضغط عليه",
        speakText: isEnd ? `${it.name}, ${it.word} ends with ${it.upper}` : `${it.name}, ${it.word}`,
        speakLang: "en",
        visualFallback: {
          label: isEnd ? `${it.upper} — ${it.word} (ينتهي بـ ${it.upper})` : it.upper,
          emoji: it.emoji,
          dir: "ltr",
          lang: "en",
        },
        answerId: ans.id,
        options,
      };
    }
    if (unit.track === "numbers") {
      const it = raw as KgNumberItem;
      return {
        kind: "listen_tap",
        id: `lt-${it.id}`,
        prompt: "اسمع الرقم واضغط عليه",
        speakText: it.ar,
        speakLang: "ar",
        visualFallback: { label: `${it.arabicIndic} = ${it.western}`, emoji: it.emoji, dir: "ltr" },
        answerId: ans.id,
        options,
      };
    }
    if (unit.track === "ar_words" || unit.track === "en_words") {
      const it = raw as KgWordItem;
      return {
        kind: "listen_tap",
        id: `lt-${it.id}`,
        prompt: "اسمع الكلمة واضغط على صورتها",
        speakText: it.text,
        speakLang: it.lang,
        visualFallback: {
          label: it.text,
          emoji: it.emoji,
          dir: it.lang === "en" ? "ltr" : "rtl",
          lang: it.lang,
        },
        answerId: ans.id,
        options,
      };
    }
    if (unit.track === "en_book") {
      const it = raw as KgBookItem;
      return {
        kind: "listen_tap",
        id: `lt-${it.id}`,
        prompt: "اسمع الكلمة واضغط على الصورة المناسبة",
        speakText: it.word,
        speakLang: "en",
        visualFallback: {
          label: `${it.word} (${it.meaning_ar})`,
          emoji: it.emoji,
          dir: "ltr",
          lang: "en",
        },
        answerId: ans.id,
        options,
      };
    }
    if (unit.track === "ar_book") {
      const it = raw as KgArBookItem;
      return {
        kind: "listen_tap",
        id: `lt-${it.id}`,
        prompt: "اسمع الكلمة واضغط على صورتها",
        speakText: it.word,
        speakLang: "ar",
        visualFallback: {
          label: it.word,
          emoji: it.emoji,
          dir: "rtl",
          lang: "ar",
        },
        answerId: ans.id,
        options,
      };
    }
    if (unit.track === "colors") {
      const it = raw as KgColorItem;
      return {
        kind: "listen_tap",
        id: `lt-${it.id}`,
        prompt: "اسمع اسم اللون واضغط عليه",
        speakText: isKg1(unit.library_id) ? it.ar : it.en,
        speakLang: isKg1(unit.library_id) ? "ar" : "en",
        visualFallback: { label: isKg1(unit.library_id) ? it.ar : `${it.ar} (${it.en})`, hex: it.hex },
        answerId: ans.id,
        options,
      };
    }
    const it = raw as KgShapeItem;
    return {
      kind: "listen_tap",
      id: `lt-${it.id}`,
      prompt: "اسمع اسم الشكل واضغط عليه",
      speakText: isKg1(unit.library_id) ? it.ar : it.en,
      speakLang: isKg1(unit.library_id) ? "ar" : "en",
      visualFallback: { label: isKg1(unit.library_id) ? it.ar : `${it.ar} (${it.en})`, svg: it.svg },
      answerId: ans.id,
      options,
    };
  });
}

function makeHarakatRounds(unit: KgUnit, rand: () => number): KgListenTapRound[] {
  const count = choiceCountFor(unit.library_id);
  const limit = roundLimitFor(unit.library_id);
  const items = unit.items as KgArLetterItem[];
  const combos: Array<{ item: KgArLetterItem; hIdx: 0 | 1 | 2 }> = [];
  for (const item of items) {
    if (Array.isArray(item.harakat) && item.harakat.length === 3) {
      combos.push({ item, hIdx: 0 }, { item, hIdx: 1 }, { item, hIdx: 2 });
    }
  }
  const picked = shuffle(combos, rand).slice(0, limit);
  const allHarakaOpts: KgOption[] = combos.map((c) => ({
    id: `${c.item.id}-h${c.hIdx}`,
    label: c.item.harakat![c.hIdx],
    lang: "ar",
    dir: "rtl",
  }));

  return picked.map(({ item, hIdx }) => {
    const targetId = `${item.id}-h${hIdx}`;
    const targetOpt: KgOption = {
      id: targetId,
      label: item.harakat![hIdx],
      lang: "ar",
      dir: "rtl",
    };
    const sameLetterOthers: KgOption[] = ([0, 1, 2] as const)
      .filter((i) => i !== hIdx)
      .map((i) => ({
        id: `${item.id}-h${i}`,
        label: item.harakat![i],
        lang: "ar",
        dir: "rtl",
      }));
    const needed = Math.min(count, allHarakaOpts.length);
    const chosen: KgOption[] = [targetOpt, ...sameLetterOthers];
    const usedLabels = new Set(chosen.map((o) => o.label));
    for (const extra of shuffle(allHarakaOpts, rand)) {
      if (chosen.length >= needed) break;
      if (!usedLabels.has(extra.label)) {
        usedLabels.add(extra.label);
        chosen.push(extra);
      }
    }
    return {
      kind: "harakat_tap",
      id: `ht-${targetId}`,
      prompt: `اسمع الصوت واضغط على الحركة الصحيحة (${HARAKA_NAMES[hIdx]})`,
      speakText: `${item.harakat![hIdx]}`,
      speakLang: "ar",
      visualFallback: {
        label: `${item.name} + ${HARAKA_NAMES[hIdx]}`,
        emoji: item.emoji,
        dir: "rtl",
        lang: "ar",
      },
      answerId: targetId,
      options: shuffle(chosen.slice(0, needed), rand),
    };
  });
}

function makeFirstLetterRounds(
  unit: KgUnit,
  neighbors: readonly KgUnit[],
  rand: () => number
): KgListenTapRound[] {
  const count = choiceCountFor(unit.library_id);
  const limit = roundLimitFor(unit.library_id);
  const isIncludedEn = (raw: KgItem) => {
    const it = raw as KgEnLetterItem;
    return it.upper !== "X" && it.word_position !== "end";
  };
  const baseItems = unit.track === "en_letters" ? unit.items.filter(isIncludedEn) : [...unit.items];
  const poolItems: KgItem[] = [...baseItems];
  if (!isKg1(unit.library_id)) {
    for (const n of neighbors) {
      if (n.track === unit.track && n.id !== unit.id) {
        const filtered = unit.track === "en_letters" ? n.items.filter(isIncludedEn) : n.items;
        poolItems.push(...filtered);
      }
    }
  }
  const poolOpts = poolItems.map((it) => itemToOption(unit.track, it));

  if (unit.track === "en_letters") {
    const items = baseItems as KgEnLetterItem[];
    const expanded: Array<{ item: KgEnLetterItem; word: string; emoji: string; idx: number }> = [];
    for (const it of items) {
      expanded.push({ item: it, word: it.word, emoji: it.emoji, idx: 0 });
      if (!isKg1(unit.library_id) && Array.isArray(it.extra_words)) {
        it.extra_words.forEach((ew, idx) => {
          expanded.push({ item: it, word: ew.text, emoji: ew.emoji, idx: idx + 1 });
        });
      }
    }
    const chosen = shuffle(expanded, rand).slice(0, limit);
    return chosen.map((c) => {
      const ans = itemToOption("en_letters", c.item);
      return {
        kind: "first_letter",
        id: `fl-${c.item.id}-${c.idx}`,
        prompt: "أول حرف في الكلمة إيه؟",
        speakText: c.word,
        speakLang: "en",
        visualFallback: {
          label: maskFirstLetter(c.word),
          emoji: c.emoji,
          word: c.word,
          wordMasked: maskFirstLetter(c.word),
          dir: "ltr",
          lang: "en",
        },
        answerId: ans.id,
        options: pickUniqueOptions(ans, poolOpts, Math.min(count, poolOpts.length), rand),
      };
    });
  }

  // ar_letters
  const items = shuffle(unit.items as KgArLetterItem[], rand).slice(0, limit);
  return items.map((it) => {
    const ans = itemToOption("ar_letters", it);
    return {
      kind: "first_letter",
      id: `fl-${it.id}`,
      prompt: "الصورة تبدأ بأي حرف؟",
      speakText: it.word,
      speakLang: "ar",
      visualFallback: {
        label: maskFirstLetter(it.word),
        emoji: it.emoji,
        word: it.word,
        wordMasked: maskFirstLetter(it.word),
        dir: "rtl",
        lang: "ar",
      },
      answerId: ans.id,
      options: pickUniqueOptions(ans, poolOpts, Math.min(count, poolOpts.length), rand),
    };
  });
}

function makeMatchRounds(unit: KgUnit, rand: () => number): KgMatchRound[] {
  const pairTarget = isKg1(unit.library_id) ? 3 : Math.min(5, Math.max(4, unit.items.length >= 5 ? 5 : 4));
  const picked = shuffle(unit.items, rand).slice(0, Math.min(pairTarget, unit.items.length));

  const pairs: KgMatchPair[] = picked.map((raw) => {
    if (unit.track === "ar_letters") {
      const it = raw as KgArLetterItem;
      return {
        id: it.id,
        left: { id: it.id, label: it.glyph, lang: "ar", dir: "rtl" },
        right: { id: it.id, label: it.word, emoji: it.emoji, lang: "ar", dir: "rtl" },
        speakText: `${it.name}، ${it.word}`,
        speakLang: "ar",
      };
    }
    if (unit.track === "en_letters") {
      const it = raw as KgEnLetterItem;
      const isEnd = it.upper === "X" || it.word_position === "end";
      return {
        id: it.id,
        left: { id: it.id, label: `${it.upper} ${it.lower}`, lang: "en", dir: "ltr" },
        right: {
          id: it.id,
          label: it.word,
          sublabel: isEnd ? `ينتهي بحرف ${it.upper}` : undefined,
          emoji: it.emoji,
          lang: "en",
          dir: "ltr",
        },
        speakText: isEnd ? `${it.name}, ${it.word} ends with ${it.upper}` : `${it.name}, ${it.word}`,
        speakLang: "en",
      };
    }
    if (unit.track === "numbers") {
      const it = raw as KgNumberItem;
      return {
        id: it.id,
        left: { id: it.id, label: it.western, sublabel: it.ar, dir: "ltr" },
        right: { id: it.id, label: it.arabicIndic, emoji: it.emoji, dir: "rtl" },
        speakText: it.ar,
        speakLang: "ar",
      };
    }
    if (unit.track === "ar_words" || unit.track === "en_words") {
      const it = raw as KgWordItem;
      return {
        id: it.id,
        left: { id: it.id, label: it.text, lang: it.lang, dir: it.lang === "en" ? "ltr" : "rtl" },
        right: { id: it.id, label: it.emoji, emoji: it.emoji, picture: it.text },
        speakText: it.text,
        speakLang: it.lang,
      };
    }
    if (unit.track === "en_book") {
      const it = raw as KgBookItem;
      return {
        id: it.id,
        left: { id: it.id, label: it.word, sublabel: it.meaning_ar, lang: "en", dir: "ltr" },
        right: { id: it.id, label: it.emoji, emoji: it.emoji, picture: it.picture },
        speakText: it.word,
        speakLang: "en",
      };
    }
    if (unit.track === "ar_book") {
      const it = raw as KgArBookItem;
      return {
        id: it.id,
        left: { id: it.id, label: it.word, lang: "ar", dir: "rtl" },
        right: { id: it.id, label: it.emoji, emoji: it.emoji, picture: it.picture },
        speakText: it.word,
        speakLang: "ar",
      };
    }
    if (unit.track === "colors") {
      const it = raw as KgColorItem;
      return {
        id: it.id,
        left: { id: it.id, label: isKg1(unit.library_id) ? it.ar : `${it.ar} (${it.en})` },
        right: { id: it.id, label: it.ar, hex: it.hex },
        speakText: it.ar,
        speakLang: "ar",
      };
    }
    const it = raw as KgShapeItem;
    return {
      id: it.id,
      left: { id: it.id, label: isKg1(unit.library_id) ? it.ar : `${it.ar} (${it.en})` },
      right: { id: it.id, label: it.ar, svg: it.svg },
      speakText: it.ar,
      speakLang: "ar",
    };
  });

  const leftItems = pairs.map((p) => p.left);
  let rightItems = shuffle(
    pairs.map((p) => p.right),
    rand
  );
  if (rightItems.length >= 2 && rightItems.every((r, idx) => r.id === leftItems[idx].id)) {
    rightItems = [...rightItems.slice(1), rightItems[0]];
  }

  return [
    {
      kind: "match",
      id: `match-${unit.id}`,
      prompt: "وصّل كل بطاقة باللي يناسبها",
      leftItems,
      rightItems,
      pairs,
    },
  ];
}

function makeCountTapRounds(
  unit: KgUnit,
  neighbors: readonly KgUnit[],
  rand: () => number
): KgCountTapRound[] {
  const count = choiceCountFor(unit.library_id);
  const limit = roundLimitFor(unit.library_id);
  const poolItems: KgNumberItem[] = [...(unit.items as KgNumberItem[])];
  if (!isKg1(unit.library_id)) {
    for (const n of neighbors) {
      if (n.track === "numbers" && n.id !== unit.id) {
        poolItems.push(...(n.items as KgNumberItem[]));
      }
    }
  }
  const poolOpts = poolItems.map((it) => itemToOption("numbers", it));
  const targets = shuffle(unit.items as KgNumberItem[], rand).slice(0, limit);

  return targets.map((it) => {
    const ans = itemToOption("numbers", it);
    return {
      kind: "count_tap",
      id: `ct-${it.id}`,
      prompt: "عدّ الأشكال واضغط على الرقم الصحيح",
      n: it.n,
      western: it.western,
      arabicIndic: it.arabicIndic,
      emoji: it.emoji,
      speakText: it.ar,
      speakLang: "ar",
      answerId: ans.id,
      options: pickUniqueOptions(ans, poolOpts, Math.min(count, poolOpts.length), rand),
    };
  });
}

function makeBuildWordRounds(
  unit: KgUnit,
  neighbors: readonly KgUnit[],
  rand: () => number
): KgBuildWordRound[] {
  const limit = roundLimitFor(unit.library_id);
  const isOne = isKg1(unit.library_id);
  const lang: "ar" | "en" = unit.track === "en_words" ? "en" : "ar";

  type BuildWordEntry = {
    id: string;
    text: string;
    meaningAr?: string;
    emoji: string;
    lang: "ar" | "en";
    letters: string[];
  };

  const toEntries = (u: KgUnit): BuildWordEntry[] => {
    if (u.track === "ar_book") {
      return (u.items as KgArBookItem[])
        .filter((it) => Array.isArray(it.letters) && it.letters.length >= 2)
        .map((it) => ({
          id: it.id,
          text: it.word,
          emoji: it.emoji,
          lang: "ar" as const,
          letters: it.letters!,
        }));
    }
    return (u.items as KgWordItem[]).map((w) => ({
      id: w.id,
      text: w.text,
      meaningAr: w.meaning_ar,
      emoji: w.emoji,
      lang: w.lang,
      letters: w.letters,
    }));
  };

  const words = shuffle(toEntries(unit), rand).slice(0, limit);

  const letterPool = new Set<string>();
  for (const u of [unit, ...neighbors]) {
    if (u.track === unit.track) {
      for (const w of toEntries(u)) {
        for (const ch of w.letters) letterPool.add(ch);
      }
    }
  }
  const fallbackPool = lang === "en" ? ["a", "e", "i", "o", "s", "t", "n", "m"] : ["ب", "ت", "ر", "س", "م", "ن", "ل", "ق"];
  for (const ch of fallbackPool) letterPool.add(ch);
  const allPool = Array.from(letterPool);

  return words.map((w) => {
    const targetLetters = [...w.letters];
    const distractorCount = isOne ? 0 : Math.min(2, Math.max(1, targetLetters.length >= 4 ? 2 : 1));
    const distractorCandidates = shuffle(
      allPool.filter((ch) => !targetLetters.includes(ch)),
      rand
    );
    const chosenBankChars = [...targetLetters, ...distractorCandidates.slice(0, distractorCount)];
    let tiles: KgWordTile[] = chosenBankChars.map((ch, idx) => ({
      tileId: `${w.id}-t-${idx}`,
      ch,
    }));
    tiles = shuffle(tiles, rand);
    if (
      tiles.length >= 2 &&
      tiles.slice(0, targetLetters.length).map((t) => t.ch).join("") === targetLetters.join("")
    ) {
      tiles = [...tiles.slice(1), tiles[0]];
    }

    return {
      kind: "build_word",
      id: `bw-${w.id}`,
      prompt: "رتّب الحروف لتكوين الكلمة",
      text: w.text,
      meaningAr: w.meaningAr,
      emoji: w.emoji,
      lang: w.lang,
      speakText: w.text,
      targetLetters,
      bank: tiles,
    };
  });
}

function makeMemoryRounds(unit: KgUnit, rand: () => number): KgMemoryRound[] {
  const maxPairs = isKg1(unit.library_id) ? 3 : 6;
  const picked = shuffle(unit.items, rand).slice(0, Math.min(maxPairs, unit.items.length));
  const cards: KgMemoryCard[] = [];

  for (const raw of picked) {
    if (unit.track === "ar_letters") {
      const it = raw as KgArLetterItem;
      cards.push(
        {
          cardId: `${it.id}-a`,
          pairId: it.id,
          label: it.glyph,
          lang: "ar",
          dir: "rtl",
          speakText: it.name,
          speakLang: "ar",
        },
        {
          cardId: `${it.id}-b`,
          pairId: it.id,
          label: it.word,
          emoji: it.emoji,
          lang: "ar",
          dir: "rtl",
          speakText: it.word,
          speakLang: "ar",
        }
      );
    } else if (unit.track === "en_letters") {
      const it = raw as KgEnLetterItem;
      if (isKg1(unit.library_id)) {
        cards.push(
          {
            cardId: `${it.id}-a`,
            pairId: it.id,
            label: it.upper,
            lang: "en",
            dir: "ltr",
            speakText: it.name,
            speakLang: "en",
          },
          {
            cardId: `${it.id}-b`,
            pairId: it.id,
            label: it.lower,
            lang: "en",
            dir: "ltr",
            speakText: it.word,
            speakLang: "en",
          }
        );
      } else {
        const isEnd = it.upper === "X" || it.word_position === "end";
        cards.push(
          {
            cardId: `${it.id}-a`,
            pairId: it.id,
            label: `${it.upper} ${it.lower}`,
            lang: "en",
            dir: "ltr",
            speakText: it.name,
            speakLang: "en",
          },
          {
            cardId: `${it.id}-b`,
            pairId: it.id,
            label: it.word,
            sublabel: isEnd ? `ينتهي بحرف ${it.upper}` : undefined,
            emoji: it.emoji,
            lang: "en",
            dir: "ltr",
            speakText: isEnd ? `${it.word} ends with ${it.upper}` : it.word,
            speakLang: "en",
          }
        );
      }
    } else if (unit.track === "numbers") {
      const it = raw as KgNumberItem;
      cards.push(
        {
          cardId: `${it.id}-a`,
          pairId: it.id,
          label: it.western,
          sublabel: it.arabicIndic,
          dir: "ltr",
          speakText: it.ar,
          speakLang: "ar",
        },
        {
          cardId: `${it.id}-b`,
          pairId: it.id,
          label: it.ar,
          emoji: it.emoji,
          dir: "rtl",
          speakText: it.ar,
          speakLang: "ar",
        }
      );
    } else if (unit.track === "ar_words" || unit.track === "en_words") {
      const it = raw as KgWordItem;
      cards.push(
        {
          cardId: `${it.id}-a`,
          pairId: it.id,
          label: it.text,
          lang: it.lang,
          dir: it.lang === "en" ? "ltr" : "rtl",
          speakText: it.text,
          speakLang: it.lang,
        },
        {
          cardId: `${it.id}-b`,
          pairId: it.id,
          label: "",
          emoji: it.emoji,
          picture: it.text,
          speakText: it.text,
          speakLang: it.lang,
        }
      );
    } else if (unit.track === "en_book") {
      const it = raw as KgBookItem;
      cards.push(
        {
          cardId: `${it.id}-a`,
          pairId: it.id,
          label: it.word,
          sublabel: it.meaning_ar,
          lang: "en",
          dir: "ltr",
          speakText: it.word,
          speakLang: "en",
        },
        {
          cardId: `${it.id}-b`,
          pairId: it.id,
          label: "",
          emoji: it.emoji,
          picture: it.picture,
          speakText: it.word,
          speakLang: "en",
        }
      );
    } else if (unit.track === "ar_book") {
      const it = raw as KgArBookItem;
      cards.push(
        {
          cardId: `${it.id}-a`,
          pairId: it.id,
          label: it.word,
          lang: "ar",
          dir: "rtl",
          speakText: it.word,
          speakLang: "ar",
        },
        {
          cardId: `${it.id}-b`,
          pairId: it.id,
          label: "",
          emoji: it.emoji,
          picture: it.picture,
          speakText: it.word,
          speakLang: "ar",
        }
      );
    } else if (unit.track === "colors") {
      const it = raw as KgColorItem;
      cards.push(
        {
          cardId: `${it.id}-a`,
          pairId: it.id,
          label: it.ar,
          sublabel: isKg1(unit.library_id) ? undefined : it.en,
          speakText: it.ar,
          speakLang: "ar",
        },
        {
          cardId: `${it.id}-b`,
          pairId: it.id,
          label: "",
          hex: it.hex,
          speakText: it.ar,
          speakLang: "ar",
        }
      );
    } else {
      const it = raw as KgShapeItem;
      cards.push(
        {
          cardId: `${it.id}-a`,
          pairId: it.id,
          label: it.ar,
          sublabel: isKg1(unit.library_id) ? undefined : it.en,
          speakText: it.ar,
          speakLang: "ar",
        },
        {
          cardId: `${it.id}-b`,
          pairId: it.id,
          label: "",
          svg: it.svg,
          speakText: it.ar,
          speakLang: "ar",
        }
      );
    }
  }

  return [
    {
      kind: "memory",
      id: `mem-${unit.id}`,
      prompt: "اقلب البطاقات وطلّع كل اثنين زي بعض",
      pairsCount: picked.length,
      cards: shuffle(cards, rand),
    },
  ];
}

interface PictureQuizEntry {
  id: string;
  word: string;
  meaningAr?: string;
  emoji: string;
  picture: string;
  lang: "ar" | "en";
  firstLetter: string;
  lastLetter?: string;
  haraka?: string;
  connected?: string;
  speakText: string;
}

function toPictureQuizEntry(track: KgTrack, raw: KgItem): PictureQuizEntry {
  if (track === "en_book") {
    const it = raw as KgBookItem;
    return {
      id: it.id,
      word: it.word,
      meaningAr: it.meaning_ar,
      emoji: it.emoji,
      picture: it.picture,
      lang: "en" as const,
      firstLetter: it.word[0]?.toUpperCase() || "",
      speakText: it.word,
    };
  }
  if (track === "ar_book") {
    const it = raw as KgArBookItem;
    return {
      id: it.id,
      word: it.word,
      meaningAr: undefined,
      emoji: it.emoji,
      picture: it.picture,
      lang: "ar" as const,
      firstLetter: it.letter,
      lastLetter: it.last_letter,
      haraka: it.haraka,
      connected: it.connected,
      speakText: it.word,
    };
  }
  if (track === "en_words" || track === "ar_words") {
    const it = raw as KgWordItem;
    const clean = stripTashkeel(it.text);
    return {
      id: it.id,
      word: it.text,
      meaningAr: it.meaning_ar,
      emoji: it.emoji,
      picture: it.text,
      lang: it.lang,
      firstLetter: it.lang === "en" ? clean[0]?.toUpperCase() || "" : Array.from(clean)[0] || "",
      speakText: it.text,
    };
  }
  if (track === "en_letters") {
    const it = raw as KgEnLetterItem;
    return {
      id: it.id,
      word: it.word,
      meaningAr: it.meaning_ar,
      emoji: it.emoji,
      picture: it.word,
      lang: "en" as const,
      firstLetter: it.upper === "X" || it.word_position === "end" ? "" : it.upper,
      speakText: it.word,
    };
  }
  const it = raw as KgArLetterItem;
  return {
    id: it.id,
    word: it.word,
    meaningAr: undefined,
    emoji: it.emoji,
    picture: it.word,
    lang: "ar" as const,
    firstLetter: it.glyph,
    speakText: it.word,
  };
}

function makePictureQuizRounds(
  unit: KgUnit,
  neighbors: readonly KgUnit[],
  rand: () => number
): KgPictureQuizRound[] {
  const count = choiceCountFor(unit.library_id);
  const limit = roundLimitFor(unit.library_id);
  const entries = unit.items.map((it) => toPictureQuizEntry(unit.track, it));
  const poolEntries = [...entries];
  if (!isKg1(unit.library_id)) {
    for (const n of neighbors) {
      if (n.track === unit.track && n.id !== unit.id) {
        poolEntries.push(...n.items.map((it) => toPictureQuizEntry(n.track, it)));
      }
    }
  }

  const picked = shuffle(entries, rand).slice(0, limit);
  const useKg2ArBookModes = unit.track === "ar_book" && !isKg1(unit.library_id);
  const modes: Array<KgPictureQuizRound["subkind"]> = useKg2ArBookModes
    ? ["pic_to_word", "word_to_pic", "pic_haraka", "pic_last_letter", "letter_form", "pic_tick_cross"]
    : ["pic_to_word", "word_to_pic", "pic_tick_cross", "pic_first_letter"];

  const letterPool = Array.from(
    new Set(
      poolEntries
        .map((e) => e.firstLetter)
        .filter((l) => Boolean(l) && l !== "X")
    )
  );
  const extraFallbackLetters =
    picked[0]?.lang === "en" ? ["B", "C", "D", "M", "S", "T"] : ["ب", "ت", "س", "ق", "م", "ن"];
  for (const ch of extraFallbackLetters) {
    if (!letterPool.includes(ch)) letterPool.push(ch);
  }

  const lastLetterPool = Array.from(
    new Set(poolEntries.map((e) => e.lastLetter).filter((l): l is string => Boolean(l)))
  );
  for (const ch of ["ب", "ت", "د", "ر", "س", "ل", "م", "ن"]) {
    if (!lastLetterPool.includes(ch)) lastLetterPool.push(ch);
  }

  const connectedPool = Array.from(
    new Set(poolEntries.map((e) => e.connected).filter((c): c is string => Boolean(c)))
  );
  for (const ch of ["بـ", "تـ", "جـ", "حـ", "خـ", "سـ", "فـ", "قـ", "كـ", "لـ", "مـ", "نـ", "عـ", "يـ"]) {
    if (!connectedPool.includes(ch)) connectedPool.push(ch);
  }

  return picked.map((target, idx) => {
    let subkind = modes[idx % modes.length];
    if (subkind === "pic_haraka" && (!target.haraka || !target.firstLetter)) {
      subkind = "pic_to_word";
    }
    if (subkind === "pic_last_letter" && (!target.lastLetter || Array.from(target.word).length < 2)) {
      subkind = "pic_to_word";
    }
    if (subkind === "letter_form" && !entries.some((e) => Boolean(e.connected))) {
      subkind = "pic_first_letter";
    }
    if (
      subkind === "pic_first_letter" &&
      (!target.firstLetter || target.firstLetter === "X" || Array.from(target.word).length < 2)
    ) {
      subkind = "pic_to_word";
    }
    if (subkind === "pic_tick_cross" && entries.length < 2) {
      subkind = "pic_to_word";
    }

    if (subkind === "pic_haraka") {
      const l = target.firstLetter;
      const forms = [`${l}\u064E`, `${l}\u064F`, `${l === "أ" ? "إ" : l}\u0650`];
      if (!forms.includes(target.haraka!)) {
        forms.unshift(target.haraka!);
      }
      const uniqueForms = Array.from(new Set(forms)).slice(0, 3);
      const hrkOpts: KgOption[] = shuffle(
        uniqueForms.map((h) => ({
          id: `hrk-${h}`,
          label: h,
          lang: "ar" as const,
          dir: "rtl" as const,
        })),
        rand
      );
      return {
        kind: "picture_quiz",
        subkind,
        id: `pq-${target.id}-${idx}`,
        prompt: "ما الصوت الأول بالتشكيل؟",
        speakText: target.word,
        speakLang: "ar",
        picture: target.picture,
        emoji: target.emoji,
        answerId: `hrk-${target.haraka!}`,
        options: hrkOpts,
      };
    }

    if (subkind === "pic_last_letter") {
      const ansOpt: KgOption = {
        id: `last-${target.lastLetter!}`,
        label: target.lastLetter!,
        lang: "ar",
        dir: "rtl",
      };
      const allLastOpts: KgOption[] = lastLetterPool.map((ch) => ({
        id: `last-${ch}`,
        label: ch,
        lang: "ar",
        dir: "rtl",
      }));
      return {
        kind: "picture_quiz",
        subkind,
        id: `pq-${target.id}-${idx}`,
        prompt: "الصورة تنتهي بأي حرف؟",
        speakText: target.speakText,
        speakLang: "ar",
        picture: target.picture,
        emoji: target.emoji,
        maskedWord: maskLastLetter(target.word),
        answerId: ansOpt.id,
        options: pickUniqueOptions(ansOpt, allLastOpts, Math.min(count, allLastOpts.length), rand),
      };
    }

    if (subkind === "letter_form") {
      const formTarget = target.connected ? target : entries.find((e) => Boolean(e.connected))!;
      const ansOpt: KgOption = {
        id: `form-${formTarget.connected!}`,
        label: formTarget.connected!,
        lang: "ar",
        dir: "rtl",
      };
      const allFormOpts: KgOption[] = connectedPool.map((ch) => ({
        id: `form-${ch}`,
        label: ch,
        lang: "ar",
        dir: "rtl",
      }));
      return {
        kind: "picture_quiz",
        subkind,
        id: `pq-${formTarget.id}-${idx}`,
        prompt: "اختار شكل الحرف المتصل في أول الكلمة",
        speakText: formTarget.firstLetter,
        speakLang: "ar",
        shownWord: formTarget.firstLetter,
        answerId: ansOpt.id,
        options: pickUniqueOptions(ansOpt, allFormOpts, Math.min(count, allFormOpts.length), rand),
      };
    }

    if (subkind === "word_to_pic") {
      const picOpts: KgOption[] = poolEntries.map((e) => ({
        id: e.id,
        label: e.word,
        emoji: e.emoji,
        picture: e.picture,
        lang: e.lang,
        dir: e.lang === "en" ? "ltr" : "rtl",
      }));
      const ans = picOpts.find((o) => o.id === target.id)!;
      return {
        kind: "picture_quiz",
        subkind,
        id: `pq-${target.id}-${idx}`,
        prompt: "اسمع وشوف الكلمة — اختار الصورة الصح",
        speakText: target.speakText,
        speakLang: target.lang,
        shownWord: target.word,
        shownMeaningAr: target.meaningAr,
        answerId: ans.id,
        options: pickUniqueOptions(ans, picOpts, Math.min(count, picOpts.length), rand),
      };
    }

    if (subkind === "pic_tick_cross") {
      const shouldMatch = rand() < 0.5;
      const otherPool = entries.filter((e) => e.id !== target.id);
      const shown = shouldMatch || otherPool.length === 0 ? target : shuffle(otherPool, rand)[0];
      return {
        kind: "picture_quiz",
        subkind,
        id: `pq-${target.id}-${idx}`,
        prompt: "هل الكلمة دي تطابق الصورة؟",
        speakText: shown.word,
        speakLang: shown.lang,
        picture: target.picture,
        emoji: target.emoji,
        shownWord: shown.word,
        shownMeaningAr: shown.meaningAr,
        answerId: shouldMatch ? "yes" : "no",
        options: [
          { id: "yes", label: "✓ صح" },
          { id: "no", label: "✗ خطأ" },
        ],
      };
    }

    if (subkind === "pic_first_letter") {
      const ansOpt: KgOption = {
        id: `ltr-${target.firstLetter}`,
        label: target.firstLetter,
        lang: target.lang,
        dir: target.lang === "en" ? "ltr" : "rtl",
      };
      const allLtrOpts: KgOption[] = letterPool.map((ch) => ({
        id: `ltr-${ch}`,
        label: ch,
        lang: target.lang,
        dir: target.lang === "en" ? "ltr" : "rtl",
      }));
      return {
        kind: "picture_quiz",
        subkind,
        id: `pq-${target.id}-${idx}`,
        prompt: "الصورة تبدأ بأي حرف؟",
        speakText: target.speakText,
        speakLang: target.lang,
        picture: target.picture,
        emoji: target.emoji,
        shownMeaningAr: target.meaningAr,
        maskedWord: maskFirstLetter(target.word),
        answerId: ansOpt.id,
        options: pickUniqueOptions(ansOpt, allLtrOpts, Math.min(count, allLtrOpts.length), rand),
      };
    }

    // pic_to_word
    const wordOpts: KgOption[] = poolEntries.map((e) => ({
      id: e.id,
      label: e.word,
      sublabel: e.meaningAr,
      lang: e.lang,
      dir: e.lang === "en" ? "ltr" : "rtl",
    }));
    const ans = wordOpts.find((o) => o.id === target.id)!;
    return {
      kind: "picture_quiz",
      subkind: "pic_to_word",
      id: `pq-${target.id}-${idx}`,
      prompt: "بُص على الصورة واختار الكلمة الصح",
      speakText: target.speakText,
      speakLang: target.lang,
      picture: target.picture,
      emoji: target.emoji,
      answerId: ans.id,
      options: pickUniqueOptions(ans, wordOpts, Math.min(count, wordOpts.length), rand),
    };
  });
}


const KG_ARITHMETIC_EMOJIS = ["🍎", "🍌", "🍓", "⚽", "🎈", "⭐", "🐥", "🚗", "🍊", "🍇"] as const;
const KG_NUMBER_WORDS_AR = [
  "صفر", "واحد", "اثنان", "ثلاثة", "أربعة", "خمسة", "ستة", "سبعة", "ثمانية", "تسعة", "عشرة",
  "أحد عشر", "اثنا عشر", "ثلاثة عشر", "أربعة عشر", "خمسة عشر", "ستة عشر", "سبعة عشر",
  "ثمانية عشر", "تسعة عشر", "عشرون",
] as const;
// Same words after «زائد/ناقص» (oblique): اثنين، اثني عشر، عشرين.
const KG_NUMBER_WORDS_AR_AFTER_OP = KG_NUMBER_WORDS_AR.map((w, n) =>
  n === 2 ? "اثنين" : n === 12 ? "اثني عشر" : n === 20 ? "عشرين" : w
);

function kgArithmeticChoices(answer: number, count: number, rand: () => number): string[] {
  const values = new Set<number>([answer]);
  const offsets = shuffle([1, -1, 2, -2, 3, -3, 10, -10], rand);
  for (const off of offsets) {
    if (values.size >= count) break;
    const v = answer + off;
    if (v >= 0 && v <= 20) values.add(v);
  }
  let v = 0;
  while (values.size < count) values.add(v++);
  return shuffle([...values], rand).map((n) => toArabicIndic(n));
}

/**
 * Generated picture addition/subtraction practice for KG.
 * KG1 stays within 10 (starting within 5); KG2 progresses to 20.
 * Deterministic for a given seed so a replay gets fresh, reproducible sets.
 */
export function makeKgArithmeticRounds(
  libraryId: KgLibraryId,
  seed: string,
  count = libraryId === "lib:kg1" ? 10 : 12
): KgMathQuizRound[] {
  const rand = seededRandom(`${seed}:kg-arithmetic:${libraryId}`);
  const kg1 = libraryId === "lib:kg1";
  const rounds: KgMathQuizRound[] = [];
  const seen = new Set<string>();

  for (let i = 0; i < count; i++) {
    const stage = i < Math.ceil(count / 3) ? 0 : i < Math.ceil((count * 2) / 3) ? 1 : 2;
    const add = i % 2 === 0;
    let left = 0;
    let right = 0;
    let answer = 0;
    for (let attempt = 0; attempt < 40; attempt++) {
      if (add) {
        const maxSum = kg1 ? (stage === 0 ? 5 : 10) : stage === 0 ? 10 : stage === 1 ? 15 : 20;
        answer = 2 + Math.floor(rand() * (maxSum - 1));
        left = 1 + Math.floor(rand() * (answer - 1));
        right = answer - left;
      } else {
        const maxLeft = kg1 ? (stage === 0 ? 5 : 10) : stage === 0 ? 10 : stage === 1 ? 15 : 20;
        left = 2 + Math.floor(rand() * (maxLeft - 1));
        right = 1 + Math.floor(rand() * left);
        answer = left - right;
      }
      const key = `${add ? "+" : "-"}:${left}:${right}`;
      if (!seen.has(key) || attempt === 39) {
        seen.add(key);
        break;
      }
    }
    const emoji = KG_ARITHMETIC_EMOJIS[Math.floor(rand() * KG_ARITHMETIC_EMOJIS.length)];
    const mode: KgMathMode = add ? "pic_add" : "pic_sub";
    const prompt = add
      ? `اجمع الصور: ${toArabicIndic(left)} + ${toArabicIndic(right)} = ؟`
      : `اطرح الصور: ${toArabicIndic(left)} − ${toArabicIndic(right)} = ؟ كم يتبقى؟`;
    // Vocalized imperatives (عُدَّ / اِخْتَرْ) so the voice reads them as
    // commands, not past-tense verbs.
    const speakText = add
      ? `كم يساوي ${KG_NUMBER_WORDS_AR[left]} زائد ${KG_NUMBER_WORDS_AR_AFTER_OP[right]}؟ عُدَّ الصور كلها ثم اِخْتَرْ الإجابة.`
      : `كم يساوي ${KG_NUMBER_WORDS_AR[left]} ناقص ${KG_NUMBER_WORDS_AR_AFTER_OP[right]}؟ عُدَّ الصور المتبقية ثم اِخْتَرْ الإجابة.`;
    const item: KgMathBookItem = {
      id: `arith-${libraryId}-${i}-${add ? "add" : "sub"}-${left}-${right}`,
      mode,
      prompt,
      speak_text: speakText,
      emoji,
      left_count: left,
      right_count: right,
      answer: toArabicIndic(answer),
      choices: kgArithmeticChoices(answer, kg1 ? 3 : 4, rand),
    };
    const rawOpts: KgOption[] = item.choices.map((label, idx) => ({
      id: `${item.id}-opt-${idx}`,
      label,
      lang: "ar",
      dir: "rtl",
    }));
    rounds.push({
      kind: "math_quiz",
      id: `mq-${item.id}`,
      mode,
      prompt,
      speakText,
      item,
      answerId: rawOpts.find((o) => o.label === item.answer)!.id,
      options: rawOpts,
    });
  }
  return rounds;
}

function makeMathQuizRounds(unit: KgUnit, rand: () => number): KgMathQuizRound[] {
  const limit = isKg1(unit.library_id) ? 6 : 8;
  const items = shuffle(unit.items as KgMathBookItem[], rand).slice(0, limit);

  const bookRounds: KgMathQuizRound[] = items.map((item) => {
    const rawOpts: KgOption[] = item.choices.map((label, i) => ({
      id: `${item.id}-opt-${i}`,
      label,
      picture: item.choice_pictures?.[i],
      lang: label === ">" || label === "<" || label === "=" ? undefined : "ar",
      dir: label === ">" || label === "<" || label === "=" ? "ltr" : "rtl",
    }));
    const options = shuffle(rawOpts, rand);
    const ansOpt = rawOpts.find((o) => o.label === item.answer) ?? rawOpts[0];

    return {
      kind: "math_quiz",
      id: `mq-${item.id}`,
      mode: item.mode,
      prompt: item.prompt,
      speakText: item.speak_text,
      item,
      answerId: ansOpt.id,
      options,
    };
  });
  // Every KG math test also drills generated picture addition/subtraction.
  const arithmetic = makeKgArithmeticRounds(
    unit.library_id,
    `${unit.id}:${Math.floor(rand() * 1_000_000_000)}`,
    4
  );
  const mixed: KgMathQuizRound[] = [];
  const maxLen = Math.max(bookRounds.length, arithmetic.length);
  for (let i = 0; i < maxLen; i++) {
    if (bookRounds[i]) mixed.push(bookRounds[i]);
    if (arithmetic[i]) mixed.push(arithmetic[i]);
  }
  return mixed;
}

export function makeRounds(
  unit: KgUnit,
  activity: KgActivityKind,
  opts: { seed: string; neighbors?: readonly KgUnit[] }
): KgRound[] {
  const rand = seededRandom(`${opts.seed}:${unit.id}:${activity}`);
  const neighbors = opts.neighbors ?? [];

  switch (activity) {
    case "trace":
      return makeTraceRounds(unit, neighbors);
    case "listen_tap":
      return makeListenTapRounds(unit, neighbors, rand);
    case "harakat_tap":
      return makeHarakatRounds(unit, rand);
    case "first_letter":
      return makeFirstLetterRounds(unit, neighbors, rand);
    case "picture_quiz":
      return makePictureQuizRounds(unit, neighbors, rand);
    case "math_quiz":
      return makeMathQuizRounds(unit, rand);
    case "match":
      return makeMatchRounds(unit, rand);
    case "count_tap":
      return makeCountTapRounds(unit, neighbors, rand);
    case "build_word":
      return makeBuildWordRounds(unit, neighbors, rand);
    case "memory":
      return makeMemoryRounds(unit, rand);
    default:
      return [];
  }
}

// ============================================================================ seed validator

function hexLuminance(hex: string): number | null {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const r = toLinear((n >> 16) & 0xff);
  const g = toLinear((n >> 8) & 0xff);
  const b = toLinear(n & 0xff);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatioOnSurface(hex: string, bgHex = "#FFFDF9"): number {
  const l1 = hexLuminance(hex);
  const l2 = hexLuminance(bgHex);
  if (l1 === null || l2 === null) return 0;
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export function isSingleUnicode12Emoji(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const s = value.trim();
  if (!s || s.length > 16) return false;
  if (s.includes("\u200D")) return false;
  const SegmenterCtor = (Intl as unknown as { Segmenter?: typeof Intl.Segmenter }).Segmenter;
  if (SegmenterCtor) {
    const segments = Array.from(new SegmenterCtor("en", { granularity: "grapheme" }).segment(s));
    if (segments.length !== 1) return false;
  }
  for (const ch of Array.from(s)) {
    const cp = ch.codePointAt(0) ?? 0;
    if (cp === 0xfe0f || cp === 0x20e3) continue;
    // Reject ASCII/letters/digits and skin tone modifiers
    if (cp < 0x2000) return false;
    if (cp >= 0x1f3fb && cp <= 0x1f3ff) return false;
    if (cp > 0x1faff) return false;
  }
  return true;
}

export function isSafeShapeSvg(svg: unknown): boolean {
  if (typeof svg !== "string") return false;
  const s = svg.trim();
  if (!s.startsWith("<svg") || !s.endsWith("</svg>")) return false;
  const lower = s.toLowerCase();
  if (lower.includes("<script") || lower.includes("http") || lower.includes("href") || lower.includes("onload")) {
    return false;
  }
  const tags = Array.from(lower.matchAll(/<\/?\s*([a-z0-9:-]+)/g)).map((m) => m[1]);
  if (tags.length < 2) return false;
  const allowed = new Set(["svg", "path", "circle", "rect", "polygon"]);
  return tags.every((t) => allowed.has(t));
}

function validateStrokes(strokes: unknown, label: string, errors: string[]) {
  if (!Array.isArray(strokes) || strokes.length === 0) {
    errors.push(`${label}: strokes must be a non-empty array of polylines`);
    return;
  }
  for (let i = 0; i < strokes.length; i++) {
    const line = strokes[i];
    if (!Array.isArray(line) || line.length < 2) {
      errors.push(`${label}: stroke[${i}] must have at least 2 points`);
      continue;
    }
    for (let j = 0; j < line.length; j++) {
      const pt = line[j];
      if (
        !Array.isArray(pt) ||
        pt.length !== 2 ||
        typeof pt[0] !== "number" ||
        typeof pt[1] !== "number" ||
        pt[0] < 0 ||
        pt[0] > 100 ||
        pt[1] < 0 ||
        pt[1] > 100
      ) {
        errors.push(`${label}: stroke[${i}][${j}] out of 0..100 bounds`);
      }
    }
  }
}

export interface KgSeedSummary {
  library_id: KgLibraryId;
  units: number;
  byTrack: Record<KgTrack, { units: number; items: number }>;
}

function normalizeWordForEmojiCheck(lang: "ar" | "en", word: string): string {
  const clean = stripTashkeel(word).trim();
  return lang === "en" ? clean.toLowerCase() : clean;
}

/** Ensures no two different words in the same language share the same emoji across seed files. */
export function validateCrossFileEmojis(seeds: readonly KgSeedFile[]): string[] {
  const errors: string[] = [];
  const byLangEmoji = new Map<string, { word: string; raw: string; where: string }[]>();

  for (const seed of seeds) {
    if (!seed || !Array.isArray(seed.units)) continue;
    for (const u of seed.units) {
      if (!u || !Array.isArray(u.items)) continue;
      for (const raw of u.items) {
        if (u.track === "ar_letters") {
          const it = raw as KgArLetterItem;
          if (it.word && it.emoji) {
            const k = `ar::${it.emoji}`;
            if (!byLangEmoji.has(k)) byLangEmoji.set(k, []);
            byLangEmoji.get(k)!.push({
              word: normalizeWordForEmojiCheck("ar", it.word),
              raw: it.word,
              where: `${seed.library_id}/${u.id}/${it.id}`,
            });
          }
        } else if (u.track === "en_letters") {
          const it = raw as KgEnLetterItem;
          if (it.word && it.emoji) {
            const k = `en::${it.emoji}`;
            if (!byLangEmoji.has(k)) byLangEmoji.set(k, []);
            byLangEmoji.get(k)!.push({
              word: normalizeWordForEmojiCheck("en", it.word),
              raw: it.word,
              where: `${seed.library_id}/${u.id}/${it.id}`,
            });
          }
          if (Array.isArray(it.extra_words)) {
            for (const ew of it.extra_words) {
              if (ew.text && ew.emoji) {
                const k = `en::${ew.emoji}`;
                if (!byLangEmoji.has(k)) byLangEmoji.set(k, []);
                byLangEmoji.get(k)!.push({
                  word: normalizeWordForEmojiCheck("en", ew.text),
                  raw: ew.text,
                  where: `${seed.library_id}/${u.id}/${it.id}:extra`,
                });
              }
            }
          }
        } else if (u.track === "en_book") {
          const it = raw as KgBookItem;
          if (it.word && it.emoji) {
            const k = `en::${it.emoji}`;
            if (!byLangEmoji.has(k)) byLangEmoji.set(k, []);
            byLangEmoji.get(k)!.push({
              word: normalizeWordForEmojiCheck("en", it.word),
              raw: it.word,
              where: `${seed.library_id}/${u.id}/${it.id}`,
            });
          }
        } else if (u.track === "ar_book") {
          const it = raw as KgArBookItem;
          if (it.word && it.emoji) {
            const k = `ar::${it.emoji}`;
            if (!byLangEmoji.has(k)) byLangEmoji.set(k, []);
            byLangEmoji.get(k)!.push({
              word: normalizeWordForEmojiCheck("ar", it.word),
              raw: it.word,
              where: `${seed.library_id}/${u.id}/${it.id}`,
            });
          }
        } else if (u.track === "ar_words" || u.track === "en_words") {
          const it = raw as KgWordItem;
          const lang = u.track === "ar_words" ? "ar" : "en";
          if (it.text && it.emoji) {
            const k = `${lang}::${it.emoji}`;
            if (!byLangEmoji.has(k)) byLangEmoji.set(k, []);
            byLangEmoji.get(k)!.push({
              word: normalizeWordForEmojiCheck(lang, it.text),
              raw: it.text,
              where: `${seed.library_id}/${u.id}/${it.id}`,
            });
          }
        }
      }
    }
  }

  for (const [key, list] of byLangEmoji) {
    const distinct = Array.from(new Set(list.map((x) => x.word)));
    if (distinct.length > 1) {
      const [lang, emoji] = key.split("::");
      const desc = list.map((x) => `${x.raw} (${x.where})`).join(" vs ");
      errors.push(`Duplicate ${lang} emoji ${emoji} across different words: ${desc}`);
    }
  }

  return errors;
}

export function validateKgSeed(
  seed: unknown,
  rawJsonText?: string
): { valid: boolean; errors: string[]; summary: KgSeedSummary | null } {
  const errors: string[] = [];
  if (rawJsonText !== undefined) {
    const lower = rawJsonText.toLowerCase();
    for (const forbidden of ["http://", "https://", "<script", "href=", "onload="]) {
      if (lower.includes(forbidden)) {
        errors.push(`Forbidden substring detected in raw JSON: ${forbidden}`);
      }
    }
  }

  if (!seed || typeof seed !== "object") {
    return { valid: false, errors: [...errors, "Seed root must be an object"], summary: null };
  }

  const obj = seed as Partial<KgSeedFile>;
  if (obj.library_id !== "lib:kg1" && obj.library_id !== "lib:kg2") {
    errors.push(`Invalid library_id: ${String(obj.library_id)}`);
    return { valid: false, errors, summary: null };
  }
  const lib = obj.library_id;
  const isOne = lib === "lib:kg1";
  const expectedGrade = isOne ? "KG1" : "KG2";
  if (obj.grade !== expectedGrade) {
    errors.push(`Expected grade ${expectedGrade}, got ${String(obj.grade)}`);
  }
  if (!Array.isArray(obj.units)) {
    errors.push("units must be an array");
    return { valid: false, errors, summary: null };
  }

  const byTrack: Record<KgTrack, { units: number; items: number }> = {
    ar_book: { units: 0, items: 0 },
    math_book: { units: 0, items: 0 },
    en_book: { units: 0, items: 0 },
    ar_letters: { units: 0, items: 0 },
    en_letters: { units: 0, items: 0 },
    numbers: { units: 0, items: 0 },
    ar_words: { units: 0, items: 0 },
    en_words: { units: 0, items: 0 },
    colors: { units: 0, items: 0 },
    shapes: { units: 0, items: 0 },
  };

  const seenUnitIds = new Set<string>();
  const seenItemIds = new Set<string>();
  const arLettersSeen: string[] = [];
  const enLettersSeen: string[] = [];
  const numbersSeen: number[] = [];

  for (const u of obj.units) {
    if (!u || typeof u !== "object") {
      errors.push("Unit entry must be an object");
      continue;
    }
    if (!u.id || typeof u.id !== "string") {
      errors.push("Unit missing string id");
      continue;
    }
    if (seenUnitIds.has(u.id)) errors.push(`Duplicate unit id: ${u.id}`);
    seenUnitIds.add(u.id);

    const bytes = new TextEncoder().encode(JSON.stringify(u)).length;
    if (bytes >= 15360) {
      errors.push(`${u.id}: unit JSON size ${bytes} >= 15 KB`);
    }

    if (!KG_TRACKS.includes(u.track)) {
      errors.push(`${u.id}: unknown track ${String(u.track)}`);
      continue;
    }
    if (!u.title || typeof u.title !== "string") errors.push(`${u.id}: missing title`);
    if (!isSingleUnicode12Emoji(u.icon)) errors.push(`${u.id}: invalid unit icon emoji (${String(u.icon)})`);

    if (!Array.isArray(u.activities) || u.activities.length === 0) {
      errors.push(`${u.id}: activities must be non-empty`);
    } else {
      for (const act of u.activities) {
        if (!KG_ACTIVITIES.includes(act)) errors.push(`${u.id}: unknown activity ${String(act)}`);
      }
    }

    if (!Array.isArray(u.items) || u.items.length < 3) {
      errors.push(`${u.id}: items must have >= 3 items`);
      continue;
    }

    byTrack[u.track].units += 1;
    byTrack[u.track].items += u.items.length;

    for (const raw of u.items) {
      if (!raw || typeof raw !== "object" || typeof (raw as { id?: unknown }).id !== "string") {
        errors.push(`${u.id}: item missing string id`);
        continue;
      }
      const itemId = (raw as { id: string }).id;
      if (seenItemIds.has(itemId)) errors.push(`${u.id}: duplicate item id ${itemId}`);
      seenItemIds.add(itemId);

      if (u.track === "ar_letters") {
        const it = raw as Partial<KgArLetterItem>;
        if (!it.glyph || Array.from(it.glyph).length !== 1 || !/[\u0621-\u064A]/.test(it.glyph)) {
          errors.push(`${itemId}: invalid Arabic letter glyph ${String(it.glyph)}`);
        } else {
          arLettersSeen.push(it.glyph);
        }
        if (!it.name || !it.word) {
          errors.push(`${itemId}: missing name or word`);
        } else if (it.glyph && Array.from(stripTashkeel(it.word))[0] !== it.glyph) {
          errors.push(`${itemId}: ar_letter word "${it.word}" does not start with "${it.glyph}"`);
        }
        if (!isSingleUnicode12Emoji(it.emoji)) errors.push(`${itemId}: invalid emoji ${String(it.emoji)}`);
        if (!isOne) {
          if (!it.forms?.initial || !it.forms?.medial || !it.forms?.final) {
            errors.push(`${itemId}: KG2 ar_letter requires forms`);
          }
          if (!Array.isArray(it.harakat) || it.harakat.length !== 3) {
            errors.push(`${itemId}: KG2 ar_letter requires 3 harakat`);
          }
        }
        if (it.strokes !== undefined) validateStrokes(it.strokes, itemId, errors);
      } else if (u.track === "en_letters") {
        const it = raw as Partial<KgEnLetterItem>;
        if (!it.upper || !/^[A-Z]$/.test(it.upper)) {
          errors.push(`${itemId}: invalid upper ${String(it.upper)}`);
        } else {
          enLettersSeen.push(it.upper);
        }
        if (!it.lower || !/^[a-z]$/.test(it.lower)) errors.push(`${itemId}: invalid lower ${String(it.lower)}`);
        const isEnd = it.upper === "X" || it.word_position === "end";
        if (!it.name || !it.word) {
          errors.push(`${itemId}: missing name or word`);
        } else if (it.upper) {
          if (isEnd) {
            if (!it.word.toLowerCase().endsWith(it.upper.toLowerCase())) {
              errors.push(`${itemId}: word "${it.word}" should end with ${it.upper}`);
            }
          } else if (it.word[0]?.toUpperCase() !== it.upper) {
            errors.push(`${itemId}: word "${it.word}" does not start with ${it.upper}`);
          }
        }
        if (!isSingleUnicode12Emoji(it.emoji)) errors.push(`${itemId}: invalid emoji ${String(it.emoji)}`);
        validateStrokes(it.strokes, itemId, errors);
        if (!isOne) {
          const allowZeroExtra = it.upper === "Q" || it.upper === "X" || it.upper === "Z";
          if (!Array.isArray(it.extra_words) || (!allowZeroExtra && it.extra_words.length < 1)) {
            errors.push(`${itemId}: KG2 en_letter requires >= 1 extra_words`);
          } else {
            for (const ew of it.extra_words) {
              if (!ew.text || !isSingleUnicode12Emoji(ew.emoji)) {
                errors.push(`${itemId}: invalid extra_word ${JSON.stringify(ew)}`);
              } else if (it.upper) {
                if (isEnd) {
                  if (!ew.text.toLowerCase().endsWith(it.upper.toLowerCase())) {
                    errors.push(`${itemId}: extra_word "${ew.text}" should end with ${it.upper}`);
                  }
                } else if (ew.text[0]?.toUpperCase() !== it.upper) {
                  errors.push(`${itemId}: extra_word "${ew.text}" does not start with ${it.upper}`);
                }
              }
            }
          }
        }
      } else if (u.track === "numbers") {
        const it = raw as Partial<KgNumberItem>;
        if (typeof it.n !== "number" || !Number.isInteger(it.n) || it.n < 0 || it.n > 20) {
          errors.push(`${itemId}: invalid n ${String(it.n)}`);
        } else {
          numbersSeen.push(it.n);
          if (it.n <= 9) validateStrokes(it.strokes, itemId, errors);
          else if (it.strokes !== undefined) validateStrokes(it.strokes, itemId, errors);
        }
        if (!it.western || !it.arabicIndic || !it.ar || !it.en) {
          errors.push(`${itemId}: number missing required text fields`);
        }
        if (!isSingleUnicode12Emoji(it.emoji)) errors.push(`${itemId}: invalid emoji ${String(it.emoji)}`);
      } else if (u.track === "ar_words" || u.track === "en_words") {
        const it = raw as Partial<KgWordItem>;
        const expectedLang = u.track === "ar_words" ? "ar" : "en";
        if (it.lang !== expectedLang) errors.push(`${itemId}: lang mismatch ${String(it.lang)}`);
        if (!it.text || !Array.isArray(it.letters) || it.letters.length < 2) {
          errors.push(`${itemId}: invalid word text/letters`);
        } else if (it.letters.join("") !== stripTashkeel(it.text)) {
          errors.push(`${itemId}: letters.join("") != stripTashkeel(text) (${it.letters.join("")} vs ${it.text})`);
        }
        if (!isSingleUnicode12Emoji(it.emoji)) errors.push(`${itemId}: invalid emoji ${String(it.emoji)}`);
      } else if (u.track === "colors") {
        const it = raw as Partial<KgColorItem>;
        if (!it.ar || !it.en || !it.hex || !/^#[0-9a-f]{6}$/i.test(it.hex.trim())) {
          errors.push(`${itemId}: color missing valid ar/en/hex`);
        }
      } else if (u.track === "shapes") {
        const it = raw as Partial<KgShapeItem>;
        if (!it.ar || !it.en || !isSafeShapeSvg(it.svg)) {
          errors.push(`${itemId}: invalid shape or unsafe svg`);
        }
      } else if (u.track === "en_book") {
        const it = raw as Partial<KgBookItem>;
        if (!it.word || !it.meaning_ar || !it.picture) {
          errors.push(`${itemId}: en_book item missing word/meaning_ar/picture`);
        }
        if (!isSingleUnicode12Emoji(it.emoji)) errors.push(`${itemId}: invalid emoji ${String(it.emoji)}`);
      } else if (u.track === "ar_book") {
        const it = raw as Partial<KgArBookItem>;
        if (!it.word || !it.letter || !it.picture) {
          errors.push(`${itemId}: ar_book item missing word/letter/picture`);
        } else {
          const normAlef = (c: string) => (c === "إ" || c === "آ" ? "أ" : c);
          const firstBase = Array.from(stripTashkeel(it.word))[0] || "";
          if (Array.from(it.letter).length !== 1 || normAlef(firstBase) !== normAlef(it.letter)) {
            errors.push(`${itemId}: ar_book letter "${it.letter}" does not match word "${it.word}"`);
          }
        }
        if (!isSingleUnicode12Emoji(it.emoji)) errors.push(`${itemId}: invalid emoji ${String(it.emoji)}`);
        if (it.letters !== undefined) {
          if (!Array.isArray(it.letters) || it.letters.length < 2 || it.letters.join("") !== stripTashkeel(it.word || "")) {
            errors.push(`${itemId}: ar_book letters mismatch for "${it.word}"`);
          }
        }
      } else if (u.track === "math_book") {
        const it = raw as Partial<KgMathBookItem>;
        const validModes = new Set<KgMathMode>([
          "count_pic",
          "ten_frame",
          "sequence",
          "compare_groups",
          "compare_nums",
          "number_bond",
          "pic_add",
          "pic_sub",
          "ordinal",
          "tall_short",
          "heavy_light",
          "bar_chart",
          "calendar",
        ]);
        if (!it.mode || !validModes.has(it.mode)) {
          errors.push(`${itemId}: invalid math_book mode ${String(it.mode)}`);
        }
        if (!it.prompt || !it.speak_text || !it.answer) {
          errors.push(`${itemId}: math_book item missing prompt/speak_text/answer`);
        }
        if (!Array.isArray(it.choices) || it.choices.length < 2 || it.choices.length > 4) {
          errors.push(`${itemId}: math_book choices must have 2..4 items`);
        } else {
          if (new Set(it.choices).size !== it.choices.length) {
            errors.push(`${itemId}: duplicate choices in math_book item`);
          }
          if (it.answer && !it.choices.includes(it.answer)) {
            errors.push(`${itemId}: math_book answer "${it.answer}" not in choices`);
          }
        }
        if (it.emoji !== undefined && !isSingleUnicode12Emoji(it.emoji)) {
          errors.push(`${itemId}: invalid emoji ${String(it.emoji)}`);
        }
      }
    }
  }

  // Exact track unit & item count checks
  const expectedCounts = isOne
    ? {
        units: 35,
        tracks: {
          ar_book: { u: 4, i: 32 },
          math_book: { u: 3, i: 18 },
          en_book: { u: 4, i: 40 },
          ar_letters: { u: 7, i: 28 },
          en_letters: { u: 6, i: 26 },
          numbers: { u: 3, i: 11 },
          ar_words: { u: 3, i: 15 },
          en_words: { u: 3, i: 15 },
          colors: { u: 1, i: 8 },
          shapes: { u: 1, i: 6 },
        },
      }
    : {
        units: 45,
        tracks: {
          ar_book: { u: 5, i: 40 },
          math_book: { u: 5, i: 40 },
          en_book: { u: 4, i: 32 },
          ar_letters: { u: 7, i: 28 },
          en_letters: { u: 6, i: 26 },
          numbers: { u: 4, i: 21 },
          ar_words: { u: 6, i: 30 },
          en_words: { u: 6, i: 30 },
          colors: { u: 1, i: 8 },
          shapes: { u: 1, i: 6 },
        },
      };

  if (obj.units.length !== expectedCounts.units) {
    errors.push(`${lib}: expected ${expectedCounts.units} units, got ${obj.units.length}`);
  }
  for (const t of KG_TRACKS) {
    const exp = expectedCounts.tracks[t];
    const got = byTrack[t];
    if (got.units !== exp.u || got.items !== exp.i) {
      errors.push(`${lib}.${t}: expected ${exp.u} units / ${exp.i} items, got ${got.units} units / ${got.items} items`);
    }
  }

  if (arLettersSeen.join("") !== ARABIC_ALPHABET_ORDER.join("")) {
    errors.push(`${lib}: Arabic letters do not match exact أبجدي order (${arLettersSeen.join("")})`);
  }
  if (enLettersSeen.join("") !== ENGLISH_ALPHABET_ORDER.join("")) {
    errors.push(`${lib}: English letters do not match exact A-Z order (${enLettersSeen.join("")})`);
  }
  const maxNum = isOne ? 10 : 20;
  const expectedNums = Array.from({ length: maxNum + 1 }, (_, i) => i).join(",");
  if (numbersSeen.join(",") !== expectedNums) {
    errors.push(`${lib}: numbers do not match 0..${maxNum} sequence`);
  }

  // Validate first_letter rounds across all letter units (X excluded, answer === word[0])
  const unitsWithLib: KgUnit[] = obj.units.map((u) => ({ ...u, library_id: lib }));
  for (const u of unitsWithLib) {
    if (u.track !== "ar_letters" && u.track !== "en_letters") continue;
    const neighbors = unitsWithLib.filter((n) => n.track === u.track && n.id !== u.id);
    const flRounds = makeRounds(u, "first_letter", { seed: "validate-first-letter", neighbors }) as KgListenTapRound[];
    for (const r of flRounds) {
      for (const o of r.options) {
        if (o.label.toUpperCase().startsWith("X ")) {
          errors.push(`${u.id}: X must not appear in first_letter options (${r.id})`);
        }
      }
      const word = r.visualFallback.word || "";
      const ansOpt = r.options.find((o) => o.id === r.answerId);
      if (!ansOpt || !word) {
        errors.push(`${u.id}: invalid first_letter round ${r.id}`);
        continue;
      }
      if (u.track === "ar_letters") {
        const firstCh = Array.from(stripTashkeel(word))[0];
        if (ansOpt.label !== firstCh) {
          errors.push(`${u.id}: first_letter mismatch for "${word}": expected "${firstCh}", got "${ansOpt.label}"`);
        }
      } else {
        const firstCh = word[0]?.toUpperCase();
        const optLetter = ansOpt.label.split(/\s+/)[0]?.toUpperCase();
        if (optLetter !== firstCh || optLetter === "X") {
          errors.push(`${u.id}: en first_letter mismatch for "${word}": got "${ansOpt.label}"`);
        }
      }
    }
  }

  for (const dupErr of validateCrossFileEmojis([{ library_id: lib, grade: expectedGrade, units: unitsWithLib }])) {
    errors.push(dupErr);
  }

  return {
    valid: errors.length === 0,
    errors,
    summary: { library_id: lib, units: obj.units.length, byTrack },
  };
}
