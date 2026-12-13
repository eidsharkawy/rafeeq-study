import { describe, expect, it } from "vitest";
import {
  buildFallbackStory,
  buildStoryPrompt,
  buildStoryQuestions,
  highlightSegments,
  parseAiStory,
  type StoryWord,
} from "../word-stories-core";

const words: StoryWord[] = [
  { id: "1", word: "apple", meaning_ar: "تفاحة", emoji: "🍎", example_en: "I eat an apple.", example_ar: "أنا آكل تفاحة." },
  { id: "2", word: "brave", meaning_ar: "شجاع", emoji: "🦁", example_en: "", example_ar: "" },
  { id: "3", word: "garden", meaning_ar: "حديقة", emoji: "🌳", example_en: "The garden is big.", example_ar: "" },
  { id: "4", word: "quickly", meaning_ar: "بسرعة", emoji: "⚡", example_en: "", example_ar: "" },
];

describe("قصة الكلمات الصعبة — القصة المحلية", () => {
  it("uses every word with its stored meaning and stored example only", () => {
    const story = buildFallbackStory(words);
    const joined = story.paragraphs.join("\n");
    for (const w of words) {
      expect(joined).toContain(w.word);
      expect(joined).toContain(w.meaning_ar);
    }
    expect(joined).toContain("I eat an apple.");
    expect(joined).toContain("أن يجمع الكلمات الصعبة التي يخطئ فيها");
    expect(joined).not.toContain("دلوقتي");
    expect(story.title.length).toBeGreaterThan(0);
  });

  it("does not quote an example that does not contain the word", () => {
    const story = buildFallbackStory([
      { ...words[0], example_en: "I like bananas.", example_ar: "" },
      words[1],
      words[2],
    ]);
    expect(story.paragraphs.join("\n")).not.toContain("bananas");
  });
});

describe("قصة الكلمات الصعبة — أسئلة الفهم", () => {
  it("asks each word's meaning with other story meanings as options, plus one reverse", () => {
    const questions = buildStoryQuestions(words, "child:2026-12-09");
    expect(questions).toHaveLength(5);
    for (const q of questions.slice(0, 4)) {
      expect(q.options).toContain(q.correct_answer);
      expect(new Set(q.options).size).toBe(q.options.length);
      expect(q.options.length).toBeGreaterThanOrEqual(3);
    }
    const reverse = questions[4];
    expect(words.map((w) => w.word)).toContain(reverse.correct_answer);
  });

  it("is deterministic for the same seed", () => {
    expect(buildStoryQuestions(words, "s")).toEqual(buildStoryQuestions(words, "s"));
  });
});

describe("قصة الكلمات الصعبة — تحقق قصة الذكاء الاصطناعي", () => {
  const good = JSON.stringify({
    title: "يوم رفيق",
    paragraphs: [
      "استيقظ رفيق في الصباح وأكل apple حمراء وهو يبتسم، ثم خرج يلعب في الـ garden القريبة من بيته مع أصحابه.",
      "كان رفيق brave فلم يخف من الكلب الصغير، وركض quickly ليلحق بأصحابه وهم يضحكون ويلعبون معاً حتى آخر اليوم.",
    ],
  });

  it("accepts a story containing every target word verbatim", () => {
    const parsed = parseAiStory(good, words);
    expect(parsed?.title).toBe("يوم رفيق");
    expect(parsed?.paragraphs).toHaveLength(2);
  });

  it("rejects a story missing a target word", () => {
    const missing = good.replace("quickly", "بسرعة");
    expect(parseAiStory(missing, words)).toBeNull();
  });

  it("rejects digits, links, non-JSON and too-short stories", () => {
    expect(parseAiStory(good.replace("الصباح", "الساعة 7 صباحاً"), words)).toBeNull();
    expect(parseAiStory(good.replace("يبتسم", "يبتسم www.example.com"), words)).toBeNull();
    expect(parseAiStory("قصة من غير JSON", words)).toBeNull();
    expect(parseAiStory(JSON.stringify({ title: "x", paragraphs: ["apple brave garden quickly"] }), words)).toBeNull();
  });

  it("prompt forbids invented facts, pins the given meanings, and demands simple Fusha", () => {
    const prompt = buildStoryPrompt(words);
    expect(prompt).toContain("ممنوع اختراع أي معلومة");
    expect(prompt).toContain("بفصحى مبسطة");
    expect(prompt).not.toContain("لهجة مصرية");
    expect(prompt).toContain("apple");
    expect(prompt).toContain("تفاحة");
  });
});

describe("قصة الكلمات الصعبة — تمييز الكلمات في النص", () => {
  it("highlights story words case-insensitively and keeps the rest plain", () => {
    const segs = highlightSegments("أكل رفيق Apple ثم لعب.", ["apple", "garden"]);
    expect(segs.filter((s) => s.highlighted).map((s) => s.text)).toEqual(["Apple"]);
    expect(segs.map((s) => s.text).join("")).toBe("أكل رفيق Apple ثم لعب.");
  });
});
