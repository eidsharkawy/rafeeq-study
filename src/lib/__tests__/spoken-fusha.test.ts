import { describe, expect, it } from "vitest";
import { fushaIntegerToWords, toSpokenFusha } from "../spoken-fusha";
import {
  buildNaturalSummaryBlocks,
  buildSummarySpeech,
  speechText,
} from "../summary-speech";
import type { LessonSummaryContent } from "../lesson-summary-core";

describe("spoken Fusha layer (Phonon)", () => {
  it("converts Egyptian content words to simple Fusha", () => {
    expect(toSpokenFusha("النبات بيكبر عشان الشمس والميه", "summary")).toBe(
      "النبات يكبر لأن الشمس والماء"
    );
    expect(toSpokenFusha("دلوقتي هنلاقي الحاجة دي جوه الارض", "story")).toBe(
      "الآن سنجد الشيء هذه داخل الأرض"
    );
    expect(toSpokenFusha("مافيش هوا هنا كمان", "word-card")).toBe(
      "لا يوجد هواء هنا أيضًا"
    );
  });

  it("verbalizes numbers, decimals, fractions, percent and units in Fusha", () => {
    expect(fushaIntegerToWords(2)).toBe("اثنان");
    expect(fushaIntegerToWords(23)).toBe("ثلاثة وعشرون");
    expect(fushaIntegerToWords(300)).toBe("ثلاثمئة");
    expect(toSpokenFusha("المسافة 5 km والحرارة 30 °C", "summary")).toBe(
      "المسافة خمسة كيلومتر والحرارة ثلاثون درجة مئوية"
    );
    expect(toSpokenFusha("النسبة 50% والكسر 3/4 والعدد 3.5", "summary")).toBe(
      "النسبة خمسون بالمئة والكسر ثلاثة على أربعة والعدد ثلاثة فاصلة خمسة"
    );
    expect(toSpokenFusha("الوزن 2 كجم والطول ١٢ سم", "summary")).toBe(
      "الوزن اثنان كيلوجرام والطول اثنا عشر سنتيمتر"
    );
    // Egyptian number words already produced by summary-speech convert too.
    expect(toSpokenFusha("تلتاشر وستمية وعشرين", "summary")).toBe(
      "ثلاثة عشر وستمئة وعشرون"
    );
  });

  it("speaks English science terms in Arabic inside Arabic prose, keeps vocab English", () => {
    expect(
      toSpokenFusha("عملية photosynthesis بتحصل في الورقة عشان النبات يكبر", "summary")
    ).toContain("البناء الضوئي");
    // A lone English vocab word (English lesson) is never rewritten.
    expect(toSpokenFusha("photosynthesis", "word-card")).toBe("photosynthesis");
    expect(toSpokenFusha("The cat is on the box", "word-card")).toBe(
      "The cat is on the box"
    );
  });

  it("never converts encouragement or instructions", () => {
    const cheer = "برافو عليك يا بطل! كده خلّصنا، يلا بينا نكمل دلوقتي";
    expect(toSpokenFusha(cheer, "encouragement")).toBe(cheer);
    const instruction = "خلّي بالك وركّز كده واختار الإجابة الصح";
    expect(toSpokenFusha(instruction, "instruction")).toBe(instruction);
  });

  it("summary builders speak Fusha content, keep Egyptian templates, and never mutate display text", () => {
    const content: LessonSummaryContent = {
      kind: "science",
      idea: "النبات بيكبر عشان الشمس والميه، وده بيحصل كل يوم",
      vocab: [{ word: "sun", meaning: "الشمس اللي بتنور الارض", example: "The sun is hot" }],
      rules: [],
      examples: [],
      mistakes: [],
      check: [],
    };
    const snapshot = JSON.stringify(content);

    const natural = buildNaturalSummaryBlocks({
      title: "النبات",
      content,
      register: "fusha",
    })
      .map((b) => b.text)
      .join(" ");
    expect(natural).toContain("النبات يكبر لأن الشمس والماء");
    expect(natural).toContain("sun"); // English vocab stays English
    // Encouragement templates stay light Egyptian.
    expect(natural).toContain("أهلاً يا بطل! النهارده هنراجع مع بعض");
    expect(natural).toContain("برافو عليك يا بطل!");

    const edge = speechText(
      buildSummarySpeech({ title: "النبات", content, register: "fusha" })
    );
    expect(edge).toContain("النبات يكبر لأن الشمس والماء");

    // Display text is byte-for-byte unchanged.
    expect(JSON.stringify(content)).toBe(snapshot);
  });

  it("egyptian register (default before Phonon) leaves summary speech as before", () => {
    const content: LessonSummaryContent = {
      kind: "science",
      idea: "النبات بيكبر عشان الشمس والميه",
      rules: [],
      examples: [],
      mistakes: [],
      check: [],
    };
    const natural = buildNaturalSummaryBlocks({
      title: "النبات",
      content,
      register: "egyptian",
    })
      .map((b) => b.text)
      .join(" ");
    expect(natural).toContain("النبات بيكبر عشان الشمس والميه");
  });
});
