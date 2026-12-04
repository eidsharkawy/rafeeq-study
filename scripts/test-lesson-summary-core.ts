import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildLessonContext,
  findArithmeticErrors,
  normalizeSummary,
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
