import assert from "node:assert/strict";
import test from "node:test";
import { ensureChoiceQuestion, isChoiceQuestionRow } from "../src/lib/quiz-choice-helper.ts";

test("isChoiceQuestionRow accepts true_false and valid mcq, rejects fill_blank", () => {
  assert.equal(isChoiceQuestionRow("true_false", []), true);
  assert.equal(isChoiceQuestionRow("mcq", ["أ", "ب", "ج", "د"]), true);
  assert.equal(isChoiceQuestionRow("fill_blank", []), false);
  assert.equal(isChoiceQuestionRow("mcq", []), false);
  assert.equal(isChoiceQuestionRow("mcq", ["وحيد"]), false);
});

test("ensureChoiceQuestion converts Arabic fill_blank to 4 unique mcq choices", () => {
  const pool = ["التربة الخصبة", "الأورال", "الرمال البيضاء", "النيل", "الدلتا", "الهيمالايا", "صح", "خطأ"];
  const res = ensureChoiceQuestion(
    {
      id: "q1",
      question_type: "fill_blank",
      prompt: "تُعرف الجبال التي تفصل بين قارتي آسيا وأوروبا باسم جبال ...............",
      options: [],
      correct_answer: "الأورال",
    },
    pool,
    "assign1:q1:1"
  );
  assert.equal(res.question_type, "mcq");
  assert.equal(res.options.length, 4);
  assert.ok(res.options.includes("الأورال"));
  assert.equal(new Set(res.options).size, 4);
  assert.ok(!res.options.includes("صح"));
  assert.ok(!res.options.includes("خطأ"));
});

test("ensureChoiceQuestion converts English preposition fill_blank cleanly", () => {
  const res = ensureChoiceQuestion(
    {
      id: "q2",
      question_type: "fill_blank",
      prompt: "My birthday is _____ Saturday.",
      options: [],
      correct_answer: "on",
    },
    ["cat", "sight", "ending"],
    "assign1:q2:1"
  );
  assert.equal(res.question_type, "mcq");
  assert.equal(res.options.length, 4);
  assert.ok(res.options.includes("on"));
  assert.equal(new Set(res.options).size, 4);
});

test("ensureChoiceQuestion handles true_false and reshuffles across retake seeds", () => {
  const tf = ensureChoiceQuestion(
    { id: "tf1", question_type: "true_false", prompt: "الشمس تشرق من الشرق", options: [], correct_answer: "صح" },
    [],
    "s1"
  );
  assert.equal(tf.question_type, "true_false");
  assert.deepEqual(tf.options, ["صح", "خطأ"]);

  const orders = new Set<string>();
  for (let attempt = 1; attempt <= 6; attempt++) {
    const res = ensureChoiceQuestion(
      {
        id: "mcq1",
        question_type: "mcq",
        prompt: "What do we use to see things?",
        options: ["sight", "hearing", "touch", "smell"],
        correct_answer: "sight",
      },
      [],
      `assign1:mcq1:${attempt}`
    );
    assert.equal(res.question_type, "mcq");
    assert.equal(res.options.length, 4);
    orders.add(res.options.join("|"));
  }
  assert.ok(orders.size > 1, "Expected option order to vary across retake attempts");
});
