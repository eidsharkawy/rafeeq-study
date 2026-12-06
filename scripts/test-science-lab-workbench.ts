import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  computeBalloonInflation,
  computeEquationBalance,
  computeSledGlide,
  pickToolIcon,
  resolveWorkbenchScene,
} from "../src/lib/science-lab-workbench.ts";

test("all 13 explicit sim.type values resolve to matching workbench scenes", () => {
  const simTypes = [
    "shadow",
    "temp-state",
    "sound-wave",
    "light-reflect",
    "lens-focus",
    "wind-car",
    "rubber-band",
    "soil-water",
    "tectonic-plates",
    "equation-balance",
    "heat-transfer",
    "photosynthesis",
    "thermal-systems",
  ] as const;

  for (const t of simTypes) {
    const res = resolveWorkbenchScene({ title: "تجربة", tools: [], sim: { type: t } });
    assert.equal(res.id, t);
    assert.ok(res.title.length > 0);
    assert.ok(res.instruction.length > 0);
  }
});

test("all 29 seeded experiments across lib-p4 and lib-m2 resolve to specialized interactive scenes", () => {
  const seedFiles = [
    "data-seed/science-lab/lib-p4.json",
    "data-seed/science-lab/lib-m2.json",
  ];
  let total = 0;

  for (const rel of seedFiles) {
    const raw = JSON.parse(fs.readFileSync(path.resolve(rel), "utf8")) as {
      labs: Array<{
        title: string;
        goal?: string;
        tools?: string[];
        sim?: { type?: string; title?: string; caption?: string } | null;
      }>;
    };
    assert.ok(raw.labs.length > 0, `${rel} should contain labs`);
    for (const lab of raw.labs) {
      total += 1;
      const meta = resolveWorkbenchScene(lab);
      assert.notEqual(
        meta.id,
        "guided-bench",
        `Expected specialized scene for seeded lab: ${lab.title}`
      );
    }
  }

  assert.equal(total, 29);
});

test("custom AI lab falls back to guided-bench and maps Arabic tool icons", () => {
  const res = resolveWorkbenchScene({
    title: "تجربة جديدة غير معروفة",
    goal: "اختبار عام",
    tools: ["كوب ماء", "عدسة مكبرة"],
    sim: null,
  });
  assert.equal(res.id, "guided-bench");
  assert.equal(pickToolIcon("كوب ماء"), "🧪");
  assert.equal(pickToolIcon("عدسة مكبرة"), "🔍");
  assert.equal(pickToolIcon("بالون أزرق"), "🎈");
  assert.equal(pickToolIcon("أداة أخرى"), "🔬");
});

test("physics & chemistry simulation math helpers behave deterministically", () => {
  assert.equal(
    computeBalloonInflation({ hasWarmWater: true, hasSugar: true, hasYeast: true, hasBalloon: true }),
    100
  );
  assert.equal(
    computeBalloonInflation({ hasWarmWater: true, hasSugar: false, hasYeast: true, hasBalloon: true }),
    35
  );
  assert.equal(
    computeBalloonInflation({ hasWarmWater: true, hasSugar: true, hasYeast: true, hasBalloon: false }),
    0
  );

  const eqBad = computeEquationBalance(1, 1, 1);
  assert.equal(eqBad.balanced, false);
  assert.notEqual(eqBad.tiltDeg, 0);

  const eqGood = computeEquationBalance(2, 1, 2);
  assert.equal(eqGood.balanced, true);
  assert.equal(eqGood.leftH, 4);
  assert.equal(eqGood.rightH, 4);
  assert.equal(eqGood.leftO, 2);
  assert.equal(eqGood.rightO, 2);
  assert.equal(eqGood.tiltDeg, 0);

  const dry = computeSledGlide({ hasStatue: true, isWetSand: false, pullForce: 80 });
  const wet = computeSledGlide({ hasStatue: true, isWetSand: true, pullForce: 80 });
  assert.ok(wet.distanceCm > dry.distanceCm * 3);
});
