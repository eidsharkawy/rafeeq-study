import { describe, expect, it } from "vitest";
import {
  buildNaturalSummaryBlocks,
  buildSummarySpeech,
  speakMathExpression,
  speechText,
} from "../summary-speech";
import type { LessonSummaryContent } from "../lesson-summary-core";

function mathSummary(idea: string): LessonSummaryContent {
  return {
    kind: "math",
    idea,
    rules: [],
    examples: [],
    mistakes: [],
    check: [],
  };
}

function bothRoutes(content: LessonSummaryContent, title = "الدرس") {
  const edge = speechText(buildSummarySpeech({ title, content }));
  const natural = buildNaturalSummaryBlocks({ title, content })
    .map((b) => b.text)
    .join(" ");
  return { edge, natural };
}

describe("summary-speech math pronunciation (TASK-math-tts)", () => {
  it("pronounces uppercase number sets by full Arabic name and preserves complements", () => {
    expect(speakMathExpression("R")).toBe("مجموعة الأعداد الحقيقية");
    expect(speakMathExpression("Q")).toBe("مجموعة الأعداد النسبية");
    expect(speakMathExpression("Q'")).toBe("مجموعة الأعداد غير النسبية");
    expect(speakMathExpression("Q\u0304")).toBe("مجموعة الأعداد غير النسبية");
    expect(speakMathExpression("Z")).toBe("مجموعة الأعداد الصحيحة");
    expect(speakMathExpression("N")).toBe("مجموعة الأعداد الطبيعية");
    expect(speakMathExpression("X'")).toBe("مكملة س");
    expect(speakMathExpression("A ⊂ R")).toBe("أ مجموعة جزئية من مجموعة الأعداد الحقيقية");
  });

  it("pronounces roots, powers, comparisons, approximations, fractions, decimals, and symbols accurately", () => {
    expect(speakMathExpression("√18")).toBe("الجذر التربيعي لـ تمنتاشر");
    expect(speakMathExpression("∛(-27)")).toBe("الجذر التكعيبي لـ سالب سبعة وعشرين");
    expect(speakMathExpression("x² = a")).toBe("س تربيع يساوي أ");
    expect(speakMathExpression("x³ = a")).toBe("س تكعيب يساوي أ");
    expect(speakMathExpression("b ≠ 0")).toBe("ب لا يساوي صفر");
    expect(speakMathExpression("a ≤ x ≤ b")).toBe("أ أصغر من أو يساوي س أصغر من أو يساوي ب");
    expect(speakMathExpression("13,620 ≈ 14,000")).toBe(
      "تلتاشر ألف وستمية وعشرين يساوي تقريباً اربعتاشر ألف"
    );
    expect(speakMathExpression("a/b")).toBe("أ على ب");
    expect(speakMathExpression("3/4")).toBe("تلاتة على اربعة");
    expect(speakMathExpression("0.5")).toBe("صفر فاصلة خمسة");
    expect(speakMathExpression("-3")).toBe("سالب تلاتة");
    expect(speakMathExpression("-√33")).toBe("سالب الجذر التربيعي لـ تلاتة وتلاتين");
    expect(speakMathExpression("π")).toBe("باي");
    expect(speakMathExpression("±√a")).toBe("زائد أو ناقص الجذر التربيعي لـ أ");
    expect(speakMathExpression("∅")).toBe("المجموعة الخالية");
    expect(speakMathExpression("فاي")).toBe("المجموعة الخالية");
  });

  it("pronounces finite, half-open, unbounded, and embedded intervals without turning brackets into commas", () => {
    expect(speakMathExpression("[2, 5]")).toBe("الفترة المغلقة من اتنين لخمسة");
    expect(speakMathExpression("]2, 5[")).toBe("الفترة المفتوحة من اتنين لخمسة");
    expect(speakMathExpression("[2, 5[")).toBe("الفترة من اتنين لخمسة، تشمل اتنين ومن غير خمسة");
    expect(speakMathExpression("]2, 5]")).toBe("الفترة من اتنين لخمسة، من غير اتنين وتشمل خمسة");

    const unboundedLeft = speakMathExpression("]-∞, 3]");
    expect(unboundedLeft).toBe("الفترة من سالب ما لا نهاية لتلاتة، وتشمل تلاتة");
    expect(unboundedLeft).not.toContain("من غير سالب ما لا نهاية");
    expect(unboundedLeft).not.toContain("من غير ما لا نهاية");

    const unboundedRight = speakMathExpression("[3, ∞[");
    expect(unboundedRight).toBe("الفترة من تلاتة لما لا نهاية، وتشمل تلاتة");
    expect(unboundedRight).not.toContain("من غير ما لا نهاية");

    expect(speakMathExpression("2 ∈ [2, 5[")).toBe(
      "اتنين ينتمي إلى الفترة من اتنين لخمسة، تشمل اتنين ومن غير خمسة"
    );
    expect(speakMathExpression("5 ∉ [2, 5[")).toBe(
      "خمسة لا ينتمي إلى الفترة من اتنين لخمسة، تشمل اتنين ومن غير خمسة"
    );
    expect(speakMathExpression("]-∞, 2[ ∪ [2, ∞[")).toBe(
      "الفترة من سالب ما لا نهاية لاتنين، من غير اتنين اتحاد الفترة من اتنين لما لا نهاية، وتشمل اتنين"
    );
    expect(speakMathExpression("X - [0, 5]")).toBe("س فرق الفترة المغلقة من صفر لخمسة");
    expect(speakMathExpression("X ∩ Y")).toBe("س تقاطع ص");
    expect(speakMathExpression("X ∪ Y")).toBe("س اتحاد ص");
  });

  it("reads real excerpts from fld-2835f8f5 and fld-76a232a3 identically cleanly on both Edge and natural routes", () => {
    const excerpts2835 = [
      "قبل كده اتعلمنا مجموعة الأعداد النسبية `Q`",
      "وهي مجموعة الأعداد الحقيقية `R`",
      "لحل المعادلة `x² = a` نأخذ الجذر التربيعي للطرفين فنحصل على `x = ±√a`",
      "لحل المعادلة `x³ = a` في `R`",
      "بما أن `√2` عدد غير نسبي أي أن `√2 ∉ Q`",
      "أوجد مجموعة حل المعادلة `x³ = 8` في مجموعة الأعداد الحقيقية `R`.",
    ];

    for (const line of excerpts2835) {
      const { edge, natural } = bothRoutes(mathSummary(line));
      expect(edge).not.toContain("نق");
      expect(natural).not.toContain("نق");
    }

    const r1 = bothRoutes(mathSummary(excerpts2835[0]));
    expect(r1.edge).toContain("مجموعة الأعداد النسبية");
    expect(r1.natural).toContain("مجموعة الأعداد النسبية");
    expect(r1.natural).not.toMatch(/مجموعة الأعداد النسبية\s+مجموعة الأعداد النسبية/);

    const r2 = bothRoutes(mathSummary(excerpts2835[1]));
    expect(r2.edge).toContain("مجموعة الأعداد الحقيقية");
    expect(r2.natural).toContain("مجموعة الأعداد الحقيقية");
    expect(r2.natural).not.toMatch(/مجموعة الأعداد الحقيقية\s+مجموعة الأعداد الحقيقية/);

    const r3 = bothRoutes(mathSummary(excerpts2835[2]));
    expect(r3.edge).toContain("س تربيع يساوي أ");
    expect(r3.edge).toContain("س يساوي زائد أو ناقص الجذر التربيعي لـ أ");
    expect(r3.natural).toContain("س تربيع يساوي أ");
    expect(r3.natural).toContain("س يساوي زائد أو ناقص الجذر التربيعي لـ أ");

    const r4 = bothRoutes(mathSummary(excerpts2835[4]));
    expect(r4.edge).toContain("الجذر التربيعي لـ اتنين لا ينتمي إلى مجموعة الأعداد النسبية");
    expect(r4.natural).toContain("الجذر التربيعي لـ اتنين لا ينتمي إلى مجموعة الأعداد النسبية");

    const excerpts76a2 = [
      "مجموعة الأعداد الحقيقية `R` (اللي هي اتحاد الأعداد النسبية وغير النسبية `R = Q ∪ Q'`)",
      "زي `[2, 5[` اللي تضم `2`",
      "مثل `]-∞, 3]`",
      "إذا كانت `X = [1, 5]` و`Y = [3, 8]`، فأوجد كلاً من `X ∩ Y` و`X ∪ Y`.",
      "مكملة الفترة `X` (وتكتب `X'`)",
      "`X' = ]3, ∞[`",
    ];

    for (const line of excerpts76a2) {
      const { edge, natural } = bothRoutes(mathSummary(line));
      expect(edge).not.toContain("نق");
      expect(natural).not.toContain("نق");
    }

    const r76_1 = bothRoutes(mathSummary(excerpts76a2[0]));
    expect(r76_1.edge).toContain(
      "مجموعة الأعداد الحقيقية يساوي مجموعة الأعداد النسبية اتحاد مجموعة الأعداد غير النسبية"
    );
    expect(r76_1.natural).toContain(
      "مجموعة الأعداد الحقيقية يساوي مجموعة الأعداد النسبية اتحاد مجموعة الأعداد غير النسبية"
    );

    const r76_2 = bothRoutes(mathSummary(excerpts76a2[1]));
    expect(r76_2.edge).toContain("الفترة من اتنين لخمسة، تشمل اتنين ومن غير خمسة");
    expect(r76_2.natural).toContain("الفترة من اتنين لخمسة، تشمل اتنين ومن غير خمسة");

    const r76_4 = bothRoutes(mathSummary(excerpts76a2[3]));
    expect(r76_4.edge).toContain("س يساوي الفترة المغلقة من واحد لخمسة");
    expect(r76_4.edge).toContain("س تقاطع ص");
    expect(r76_4.natural).toContain("س يساوي الفترة المغلقة من واحد لخمسة");
    expect(r76_4.natural).toContain("ص يساوي الفترة المغلقة من تلاتة لتمانية");
    expect(r76_4.natural).toContain("س اتحاد ص");

    const r76_5 = bothRoutes(mathSummary(excerpts76a2[4]));
    expect(r76_5.edge).toContain("مكملة س");
    expect(r76_5.natural).toContain("مكملة س");

    const r76_6 = bothRoutes(mathSummary(excerpts76a2[5]));
    expect(r76_6.edge).toContain("مكملة س يساوي الفترة من تلاتة لما لا نهاية، من غير تلاتة");
    expect(r76_6.natural).toContain("مكملة س يساوي الفترة من تلاتة لما لا نهاية، من غير تلاتة");
  });

  it("handles standalone set letters R, Q, Q', Z, N in Arabic math prose outside backticks", () => {
    const res = bothRoutes(mathSummary("أي عدد في Q ينتمي إلى R وليس في Q'، مثل Z و N."));
    expect(res.edge).toContain("مجموعة الأعداد النسبية");
    expect(res.edge).toContain("مجموعة الأعداد الحقيقية");
    expect(res.edge).toContain("مجموعة الأعداد غير النسبية");
    expect(res.edge).toContain("مجموعة الأعداد الصحيحة");
    expect(res.edge).toContain("مجموعة الأعداد الطبيعية");

    expect(res.natural).toContain("مجموعة الأعداد النسبية");
    expect(res.natural).toContain("مجموعة الأعداد الحقيقية");
    expect(res.natural).toContain("مجموعة الأعداد غير النسبية");
    expect(res.natural).toContain("مجموعة الأعداد الصحيحة");
    expect(res.natural).toContain("مجموعة الأعداد الطبيعية");
  });

  it("preserves variables, measurement units, and non-math subject pronunciation (regression)", () => {
    expect(speakMathExpression("x + y + z")).toBe("س زائد ص زائد ع");
    expect(speakMathExpression("3 كجم = 3 × 1000 جم")).toBe(
      "تلاتة كيلوجرام يساوي تلاتة ضرب ألف جرام"
    );
    expect(speakMathExpression("5 m")).toBe("خمسة متر");
    expect(speakMathExpression("10 s")).toBe("عشرة ثانية");

    const englishSummary: LessonSummaryContent = {
      kind: "english",
      idea: "We use the letter R and Q and N in words like Queen and Rabbit.",
      vocab: [{ word: "Rabbit", meaning: "أرنب", example: "R is for Rabbit." }],
      rules: [{ name: "Capital letters", statement: "Start names with R, Q, Z, or N." }],
      examples: [{ problem: "Say: Red Question Zoo Nest", steps: [], answer: "R Q Z N" }],
      mistakes: [],
      check: [{ question: "What word starts with Q?", answer: "Queen" }],
    };

    const { edge, natural } = bothRoutes(englishSummary, "Unit 1 Phonics");
    expect(edge).not.toContain("مجموعة الأعداد");
    expect(natural).not.toContain("مجموعة الأعداد");
    expect(edge).toContain("Queen");
    expect(natural).toContain("Queen");
    expect(natural).toContain("R is for Rabbit");

    const scienceSummary: LessonSummaryContent = {
      kind: "science",
      idea: "يحتاج النبات ضوء الشمس لإنتاج الغذاء مثل `Oxygen` وغاز CO2 و`3 × 4 = 12`.",
      rules: [{ name: "الكتلة والطول", statement: "نقيس الطول بوحدة `5 m` والكتلة بوحدة `3 كجم`." }],
      examples: [{ problem: "مثال `10 + 2`", steps: ["نجمع"], answer: "12" }],
      mistakes: [],
      check: [{ question: "ما وحدة الكتلة؟", answer: "الكيلوجرام" }],
    };
    const sci = bothRoutes(scienceSummary, "Photosynthesis");
    expect(sci.edge).toContain("Oxygen");
    expect(sci.edge).toContain("CO2");
    expect(sci.natural).toContain("Oxygen");
    expect(sci.natural).toContain("CO2");
    expect(sci.natural).toContain("تلاتة ضرب اربعة يساوي اتناشر");
    expect(sci.natural).toContain("خمسة متر");
    expect(sci.natural).toContain("تلاتة كيلوجرام");
  });
});
