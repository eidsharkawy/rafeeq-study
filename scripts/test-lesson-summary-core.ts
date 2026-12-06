import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildLessonContext,
  buildSummaryPrompt,
  findArithmeticErrors,
  findUngroundedQuotes,
  isUnitEligibleForSummary,
  minContextChars,
  normalizeSummary,
  resolveSummaryKind,
  parseSourceChunks,
  pickSourceChunks,
} from "../src/lib/lesson-summary-core.ts";

test("source chunks parse and filter by page range", () => {
  const chunks = parseSourceChunks("(ص 3-10): أ\nب\n(ص 11-18): ج\n(ص 19): د");
  assert.deepEqual(chunks.map((c) => [c.from, c.to]), [[3, 10], [11, 18], [19, 19]]);
  assert.deepEqual(pickSourceChunks(chunks, 12, 14).map((c) => c.text), ["ج"]);
  assert.equal(pickSourceChunks(chunks, 1, 300).length, 0, "huge span means noisy pages: no chunks");
  assert.equal(pickSourceChunks(chunks, null, null).length, 0);
});

test("context includes cards, questions and chunks, and is capped", () => {
  const ctx = buildLessonContext({
    cards: [{ front: "س", back: "ج", source_page: 5 }],
    questions: [{ prompt: "ما؟", correct_answer: "x", explanation_ar: "لأن", source_page: 6 }],
    chunks: [{ from: 1, to: 9, text: "نص" }],
  });
  assert.match(ctx, /\(ص 1-9\): نص/);
  assert.match(ctx, /\[ص 5\] س: س/);
  assert.match(ctx, /\[ص 6\] ما؟ => x \(لأن\)/);
  const big = buildLessonContext({ cards: Array.from({ length: 500 }, () => ({ front: "س".repeat(100), back: "ج".repeat(100) })), questions: [], chunks: [] });
  assert.ok(big.length <= 14000);
});

test("normalizeSummary needs idea, rules, 2+ examples and 3+ checks", () => {
  const ok = {
    idea: "ف",
    rules: [{ name: "ق", statement: "ن" }],
    examples: [1, 2].map(() => ({ problem: "م", steps: ["خ"], answer: "ج" })),
    mistakes: [{ mistake: "غ", correction: "ص" }],
    check: [1, 2, 3].map(() => ({ question: "س", answer: "ج" })),
  };
  assert.ok(normalizeSummary(ok));
  assert.equal(normalizeSummary({ ...ok, examples: ok.examples.slice(0, 1) }), null);
  assert.equal(normalizeSummary({ ...ok, check: ok.check.slice(0, 2) }), null);
  assert.equal(normalizeSummary(null), null);
});

test("arithmetic checker flags wrong plain-number statements only", () => {
  assert.deepEqual(findArithmeticErrors("`3 × 4 = 12` و `10 ÷ 2 = 5` و `2 + 3 = 5 = 10 ÷ 2`"), []);
  assert.deepEqual(findArithmeticErrors("`3 × 4 = 13`"), ["3 × 4 = 13"]);
  assert.deepEqual(findArithmeticErrors("`√12 = 2√3` و `x + 2 = 5` و `]2, 5[`"), []);
  assert.deepEqual(findArithmeticErrors("`(2 + 3) × 4 = 21`"), ["(2 + 3) × 4 = 21"]);
});

test("summary kind comes from subject type, with religion told apart by the subject name", () => {
  assert.equal(resolveSummaryKind("arabic", "التربية الدينية الإسلامية"), "religion");
  assert.equal(resolveSummaryKind("arabic", "سلاح التلميذ في اللغة العربية للصف الرابع"), "arabic");
  assert.equal(resolveSummaryKind("english", "English Primary 4"), "english");
  assert.equal(resolveSummaryKind("math", "الرياضيات"), "math");
  assert.equal(resolveSummaryKind("social", "x"), "social");
  assert.equal(resolveSummaryKind("other", "x"), "other");
  assert.equal(minContextChars("math"), 200);
  assert.equal(minContextChars("science"), 260);
  assert.ok(minContextChars("science") > minContextChars("math"));
});

test("isUnitEligibleForSummary accepts all subjects and container units with direct items", () => {
  for (const subject_type of ["math", "english", "arabic", "science", "social", "other"]) {
    assert.equal(
      isUnitEligibleForSummary({ kind: "unit", subject_type, hasChildren: false, directItems: 0 }),
      true
    );
  }
  assert.equal(
    isUnitEligibleForSummary({ kind: "unit", subject_type: "science", hasChildren: true, directItems: 5 }),
    true
  );
  assert.equal(
    isUnitEligibleForSummary({ kind: "unit", subject_type: "social", hasChildren: true, directItems: 0 }),
    false
  );
  assert.equal(
    isUnitEligibleForSummary({ kind: "subject", subject_type: "arabic", hasChildren: false, directItems: 10 }),
    false
  );
  assert.equal(
    isUnitEligibleForSummary({ kind: "grade", subject_type: "other", hasChildren: false, directItems: 10 }),
    false
  );
});

test("non-math summaries need fewer examples, keep vocab, and are tagged with their kind", () => {
  const raw = {
    idea: "ف",
    vocab: [{ word: "apple", meaning: "تفاحة", example: "I eat an apple." }, { word: "", meaning: "x" }],
    rules: [{ name: "ق", statement: "ن" }],
    examples: [{ problem: "I see a cat.", steps: [], answer: "ملحوظة" }],
    mistakes: [],
    check: [1, 2, 3].map(() => ({ question: "س", answer: "ج" })),
  };
  const out = normalizeSummary(raw, "english");
  assert.ok(out);
  assert.equal(out.kind, "english");
  assert.deepEqual(out.vocab?.map((v) => v.word), ["apple"]);
  assert.equal(normalizeSummary(raw, "math"), null, "math still demands two fully worked examples");
});

test("prompts differ per subject and religion forbids invented quotes", () => {
  const base = { title: "درس", gradeLevel: "الصف الرابع الابتدائي", contextText: "نص" };
  const rel = buildSummaryPrompt({ ...base, kind: "religion" });
  assert.match(rel, /لا تؤلف آية/);
  assert.match(buildSummaryPrompt({ ...base, kind: "english" }), /vocab/);
  assert.match(buildSummaryPrompt({ ...base, kind: "science" }), /من حياة الطفل/);
  assert.match(buildSummaryPrompt({ ...base, kind: "math" }), /معلم رياضيات/);
  assert.match(rel, /جمل قصيرة/);
});

test("quote check accepts verses present in the material (ignoring vowel marks) and flags invented ones", () => {
  const ctx = "قال تعالى: ﴿إِذَا السَّمَاءُ انفَطَرَتْ﴾ وهي أول آية في سورة الانفطار";
  const mk = (t: string) => ({
    idea: t,
    rules: [{ name: "ق", statement: "ن" }],
    examples: [],
    mistakes: [],
    check: [],
  });
  assert.deepEqual(findUngroundedQuotes(mk("﴿إذا السماء انفطرت﴾"), ctx), []);
  assert.deepEqual(findUngroundedQuotes(mk("قالت الآية ﴿وَقُلْ رَبِّ زِدْنِي عِلْمًا﴾"), ctx), ["وَقُلْ رَبِّ زِدْنِي عِلْمًا"]);
  assert.deepEqual(findUngroundedQuotes(mk("«قصير»"), ctx), [], "very short quotes are ignored");
});
