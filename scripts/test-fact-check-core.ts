import assert from "node:assert/strict";
import { test } from "node:test";
import { buildFactPrompt, mockFactVerdicts, parseFactVerdicts, parsePageChunks, selectPageText, summaryClaims } from "../src/lib/fact-check-core.ts";

test("page chunks parse, plain text becomes one chunk", () => {
  const c = parsePageChunks("(ص 3-10): أ\nب\n(ص 11): ج");
  assert.deepEqual(c.map((x) => [x.from, x.to, x.text]), [[3, 10, "أ\nب"], [11, 11, "ج"]]);
  assert.deepEqual(parsePageChunks("نص بدون صفحات").map((x) => x.from), [0]);
  assert.equal(parsePageChunks("").length, 0);
});

test("page text picks chunks near the items' pages and caps size", () => {
  const src = "(ص 1-2): بعيد\n(ص 20-21): فيليب الثاني وحد المدن\n(ص 22): الاسكندر\n(ص 90): اخر";
  const t = selectPageText([src], [21]);
  assert.match(t, /فيليب/);
  assert.match(t, /الاسكندر/);
  assert.doesNotMatch(t, /بعيد|اخر/);
  assert.match(selectPageText([src], []), /بعيد/);
  assert.ok(selectPageText(["(ص 1): " + "x".repeat(50000)], [1], 1000).length <= 1010);
});

test("verdicts are validated", () => {
  const v = parseFactVerdicts(JSON.stringify({ r: [{ i: 0, verdict: "contradicted", note: "n", correct: "فيليب" }, { i: 0, verdict: "unsupported" }, { i: 9, verdict: "contradicted" }, { i: 1, verdict: "ok" }] }), 2);
  assert.equal(v.length, 1);
  assert.equal(v[0].correct, "فيليب");
  assert.throws(() => parseFactVerdicts("", 1));
  assert.deepEqual(mockFactVerdicts(["a [[fact]]", "b", "c [[unsupported]]"]).map((x) => [x.i, x.verdict]), [[0, "contradicted"], [2, "unsupported"]]);
});

test("summary claims skip math worked examples", () => {
  const base = { idea: "فكرة", rules: [{ name: "ق", statement: "س" }], examples: [{ problem: "2+2", answer: "4" }], mistakes: [{ mistake: "m", correction: "c" }], check: [{ question: "q", answer: "a" }] };
  assert.equal(summaryClaims({ ...base, kind: "math" }).length, 4);
  assert.equal(summaryClaims({ ...base, kind: "social" }).length, 5);
  assert.match(buildFactPrompt({ subjectName: "دراسات", gradeLevel: "m2", pageText: "نص", items: ["x"] }), /\[0\] x/);
});
