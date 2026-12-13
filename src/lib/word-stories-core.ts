import { seededRand, seededShuffle } from "./bedtime-review-core";

/**
 * قصص قصيرة بالكلمات الصعبة — pure story/question logic (no DB, tested).
 *
 * Safety rule: nothing in a story may invent school facts. The local
 * fallback is built only from the child's own words, their stored
 * meanings, and their stored example sentences, inside neutral narrative
 * frames that are true by construction («قال رفيق: كلمة X معناها Y»).
 * When Gemini is available it may write a nicer story, but the result is
 * validated (every target word present, length bounds, no links/markdown,
 * no digits that could smuggle in invented facts) and rejected in favour
 * of the fallback on any doubt. Comprehension questions are always
 * generated locally and deterministically from the same words/meanings,
 * never by the model.
 */

export const STORY_MIN_WORDS = 3;
export const STORY_MAX_WORDS = 6;

export interface StoryWord {
  id: string;
  word: string;
  meaning_ar: string;
  emoji: string;
  example_en: string;
  example_ar: string;
}

export interface StoryQuestion {
  id: string;
  word_id: string;
  prompt: string;
  options: string[];
  correct_answer: string;
}

export interface WordStory {
  title: string;
  paragraphs: string[];
  words: Array<{ id: string; word: string; meaning_ar: string; emoji: string }>;
  questions: StoryQuestion[];
  source: "gemini" | "fallback";
}

/** Frames are deliberately content-free: they assert nothing but the word/meaning pair itself. */
const FRAMES: Array<(w: StoryWord) => string> = [
  (w) => `وقف رفيق أمام السبورة وكتب كلمة «${w.word}» بخط كبير، وقال: معناها «${w.meaning_ar}».`,
  (w) => `فتح رفيق دفتره فوجد كلمة «${w.word}» تنتظره، فابتسم وقال: معناها «${w.meaning_ar}»، أنا أذكرها!`,
  (w) => `سأل رفيق صديقه: هل تعرف كلمة «${w.word}»؟ ضحك صديقه وقال: طبعًا، معناها «${w.meaning_ar}».`,
  (w) => `علّق رفيق بطاقة على الحائط مكتوبًا عليها «${w.word}»، وتحتَها معناها «${w.meaning_ar}» ليراها كل يوم.`,
  (w) => `همس رفيق لنفسه وهو يذاكر: «${w.word}»… «${w.meaning_ar}»… وكرّرها ثلاث مرات حتى لا ينساها.`,
  (w) => `في آخر اليوم، راجع رفيق كلمة «${w.word}» وقال بثقة: معناها «${w.meaning_ar}»، هكذا حفظتها.`,
];

export function buildFallbackStory(words: readonly StoryWord[]): { title: string; paragraphs: string[] } {
  const picked = words.slice(0, STORY_MAX_WORDS);
  const paragraphs: string[] = [
    "في يوم من الأيام، قرر رفيق أن يجمع الكلمات الصعبة التي يخطئ فيها، وأن يصنع منها قصة صغيرة ليتذكرها.",
  ];
  picked.forEach((w, i) => {
    let p = FRAMES[i % FRAMES.length](w);
    const example = w.example_en.trim();
    if (example && example.toLowerCase().includes(w.word.trim().toLowerCase())) {
      p += ` وكتب مثالًا عليها من كتابه: ${example}`;
      if (w.example_ar.trim()) p += ` (${w.example_ar.trim()})`;
    }
    paragraphs.push(p);
  });
  paragraphs.push(
    "وعندما انتهى، أغلق رفيق دفتره وهو سعيد، لأنه عرف أن الكلمات الصعبة تصبح صديقة لنا عندما نراها في قصة. والآن جاء دورك: أجب عن الأسئلة التالية، وانظر كم تتذكر!"
  );
  return { title: "رفيق والكلمات الصعبة", paragraphs };
}

/**
 * Deterministic comprehension questions: meaning of each story word
 * (options are the other story words' meanings), plus one reverse
 * question («أي كلمة معناها…؟») when there are enough words.
 */
export function buildStoryQuestions(words: readonly StoryWord[], seed: string): StoryQuestion[] {
  const picked = words.slice(0, STORY_MAX_WORDS);
  const rand = seededRand(seed);
  const questions: StoryQuestion[] = [];
  picked.forEach((w, i) => {
    const distractors = seededShuffle(
      picked.filter((p) => p.id !== w.id && p.meaning_ar.trim() !== w.meaning_ar.trim()),
      rand
    )
      .slice(0, 3)
      .map((p) => p.meaning_ar.trim());
    if (distractors.length < 2) return;
    questions.push({
      id: `q${i + 1}`,
      word_id: w.id,
      prompt: `في القصة، ما معنى كلمة «${w.word}»؟`,
      options: seededShuffle([w.meaning_ar.trim(), ...distractors], rand),
      correct_answer: w.meaning_ar.trim(),
    });
  });
  if (picked.length >= 4) {
    const target = picked[Math.floor(rand() * picked.length)];
    const distractors = seededShuffle(
      picked.filter((p) => p.id !== target.id),
      rand
    )
      .slice(0, 3)
      .map((p) => p.word.trim());
    questions.push({
      id: `q${questions.length + 1}`,
      word_id: target.id,
      prompt: `أي كلمة في القصة معناها «${target.meaning_ar.trim()}»؟`,
      options: seededShuffle([target.word.trim(), ...distractors], rand),
      correct_answer: target.word.trim(),
    });
  }
  return questions;
}

export function buildStoryPrompt(words: readonly StoryWord[]): string {
  const lines = words
    .slice(0, STORY_MAX_WORDS)
    .map(
      (w) =>
        `- الكلمة: ${w.word} | معناها بالعربي: ${w.meaning_ar}` +
        (w.example_en.trim() ? ` | مثال من كتاب الطفل: ${w.example_en.trim()}` : "")
    )
    .join("\n");
  return [
    "اكتب قصة قصيرة جدًا بفصحى مبسطة مناسبة لطفل في المدرسة، بطلها «رفيق»، من أولها إلى آخرها دون أي كلمات عامية.",
    "يجب أن تستخدم القصة كل كلمة من الكلمات التالية بنفس كتابتها تمامًا، وأن تضعها في سياق يوضح معناها:",
    lines,
    "",
    "قواعد صارمة:",
    "- ممنوع اختراع أي معلومة دراسية أو علمية أو تاريخية أو أرقام أو أسماء أماكن حقيقية؛ القصة خيالية بسيطة عن مواقف يومية عادية فقط.",
    "- ممنوع تغيير معنى أي كلمة عن المعنى المكتوب أعلاه، والكلمات الإنجليزية ومعانيها تبقى كما هي تمامًا.",
    "- من 4 إلى 7 جمل قصيرة بفصحى مبسطة، مقسّمة على 3 أو 4 فقرات.",
    "- من دون عناوين جانبية ولا نجوم ولا روابط ولا أرقام.",
    'أعد JSON فقط بهذا الشكل: {"title":"عنوان قصير","paragraphs":["فقرة","فقرة"]}', 
  ].join("\n");
}

/** Parse + validate a model story. Returns null on any doubt → caller falls back. */
export function parseAiStory(
  raw: string,
  words: readonly StoryWord[]
): { title: string; paragraphs: string[] } | null {
  const text = String(raw || "").trim();
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  let parsed: { title?: unknown; paragraphs?: unknown };
  try {
    parsed = JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
  const title = typeof parsed.title === "string" ? parsed.title.replace(/[*_`#]/g, "").trim().slice(0, 80) : "";
  const paragraphs = Array.isArray(parsed.paragraphs)
    ? parsed.paragraphs
        .map((p) => String(p || "").replace(/[*_`#]/g, "").trim())
        .filter(Boolean)
        .slice(0, 6)
    : [];
  if (!title || paragraphs.length < 2) return null;
  const joined = paragraphs.join("\n");
  if (joined.length < 120 || joined.length > 2500) return null;
  // No links, no digits (invented-fact smuggling), every target word present verbatim.
  if (/https?:|www\./i.test(joined)) return null;
  if (/[0-9٠-٩]/.test(joined)) return null;
  const lower = joined.toLowerCase();
  for (const w of words.slice(0, STORY_MAX_WORDS)) {
    if (!lower.includes(w.word.trim().toLowerCase())) return null;
  }
  return { title, paragraphs };
}

/** Split a paragraph into plain/highlighted segments around the story words. */
export function highlightSegments(
  paragraph: string,
  words: readonly string[]
): Array<{ text: string; highlighted: boolean }> {
  const targets = words.map((w) => w.trim()).filter(Boolean).sort((a, b) => b.length - a.length);
  if (!targets.length) return [{ text: paragraph, highlighted: false }];
  const escaped = targets.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const re = new RegExp(`(${escaped.join("|")})`, "gi");
  const lowerTargets = new Set(targets.map((t) => t.toLowerCase()));
  return paragraph
    .split(re)
    .filter((s) => s !== "")
    .map((s) => ({ text: s, highlighted: lowerTargets.has(s.toLowerCase()) }));
}
