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
    expect(toSpokenFusha("المسافة ٥ كم", "summary")).toBe("المسافة خمسة كيلومتر");
    // Bare «كم» is the question word, never the kilometre abbreviation:
    // KG arithmetic must not be read as «كيلومتر يساوي ثلاثة زائد اثنين؟».
    expect(
      toSpokenFusha("كم يساوي ثلاثة زائد اثنين؟ عُدَّ الصور كلها ثم اِخْتَرْ الإجابة.", "instruction")
    ).toBe("كم يساوي ثلاثة زائد اثنين؟ عُدَّ الصور كلها ثم اِخْتَرْ الإجابة.");
    expect(
      toSpokenFusha("كم يساوي تسعة ناقص خمسة؟ عُدَّ الصور المتبقية ثم اِخْتَرْ الإجابة.", "instruction")
    ).toBe("كم يساوي تسعة ناقص خمسة؟ عُدَّ الصور المتبقية ثم اِخْتَرْ الإجابة.");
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

  it("converts encouragement and instructions to simple Fusha too", () => {
    expect(
      toSpokenFusha("برافو عليك يا بطل! كده خلّصنا، يلا بينا نكمل دلوقتي", "encouragement")
    ).toBe("أحسنت عليك يا بطل! هكذا أنهينا، هيا بنا نكمل الآن");
    expect(
      toSpokenFusha("خلّي بالك وركّز كده واختار الإجابة الصح", "instruction")
    ).toBe("انتبه وركز هكذا واختار الإجابة الصواب");
    expect(
      toSpokenFusha("أهلاً يا بطل! النهارده هنراجع مع بعض", "encouragement")
    ).toBe("أهلًا بك يا بطل! اليوم سنراجع مع بعض");
    expect(toSpokenFusha("يلا قولها ورايا", "word-card")).toBe("هيا قلها معي");
  });

  it("summary builders speak Fusha content and templates, and never mutate display text", () => {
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
    // Encouragement/instruction templates speak simple Fusha too.
    expect(natural).toContain("أهلًا بك يا بطل! اليوم سنراجع معًا ملخص درس: النبات.");
    expect(natural).toContain("أحسنت يا بطل! هكذا أنهينا الملخص. بالتوفيق!");
    expect(natural).not.toContain("النهارده");
    expect(natural).not.toContain("برافو");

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
