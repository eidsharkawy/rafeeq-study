import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  choiceCountFor,
  computeStars,
  makeRounds,
  stripTashkeel,
  toArabicIndic,
  validateKgSeed,
  type KgListenTapRound,
  type KgSeedFile,
  type KgUnit,
} from "../src/lib/kg-engine.ts";

const kg1Raw = fs.readFileSync(path.resolve(process.cwd(), "data-seed/kg/kg1.json"), "utf8");
const kg2Raw = fs.readFileSync(path.resolve(process.cwd(), "data-seed/kg/kg2.json"), "utf8");
const kg1Seed = JSON.parse(kg1Raw) as KgSeedFile;
const kg2Seed = JSON.parse(kg2Raw) as KgSeedFile;

function addLib(seed: KgSeedFile): KgUnit[] {
  return seed.units.map((u) => ({ ...u, library_id: seed.library_id }));
}

const kg1Units = addLib(kg1Seed);
const kg2Units = addLib(kg2Seed);

test("seed validator accepts kg1.json and kg2.json with exact counts", () => {
  const r1 = validateKgSeed(kg1Seed, kg1Raw);
  assert.equal(r1.valid, true, `kg1 errors: ${r1.errors.join("; ")}`);
  assert.equal(r1.summary?.units, 24);

  const r2 = validateKgSeed(kg2Seed, kg2Raw);
  assert.equal(r2.valid, true, `kg2 errors: ${r2.errors.join("; ")}`);
  assert.equal(r2.summary?.units, 31);
});

test("seed validator rejects doctored seeds with <script> or bad counts", () => {
  const doctoredRaw = kg1Raw.replace('"أسد"', '"<script>alert(1)</script>"');
  const doctored = JSON.parse(doctoredRaw);
  const res = validateKgSeed(doctored, doctoredRaw);
  assert.equal(res.valid, false);
  assert.ok(res.errors.some((e) => e.toLowerCase().includes("<script")));

  const shortSeed = { ...kg1Seed, units: kg1Seed.units.slice(0, 2) };
  const res2 = validateKgSeed(shortSeed);
  assert.equal(res2.valid, false);
});

test("computeStars enforces <=1 => 3, <=4 => 2, else 1 and clamps edge values", () => {
  assert.equal(computeStars(0), 3);
  assert.equal(computeStars(1), 3);
  assert.equal(computeStars(2), 2);
  assert.equal(computeStars(4), 2);
  assert.equal(computeStars(5), 1);
  assert.equal(computeStars(99), 1);
  assert.equal(computeStars(-5), 3);
  assert.equal(computeStars(999), 1);
});

test("arabic-indic digits & tashkeel stripping work cleanly", () => {
  assert.equal(toArabicIndic(0), "٠");
  assert.equal(toArabicIndic(20), "٢٠");
  assert.equal(toArabicIndic("15"), "١٥");
  assert.equal(stripTashkeel("بَطَّة"), "بطة");
  assert.equal(stripTashkeel("أَسَد"), "أسد");
});

test("makeRounds is deterministic per seed and never produces duplicate options", () => {
  for (const unit of [...kg1Units, ...kg2Units]) {
    const neighbors = (unit.library_id === "lib:kg1" ? kg1Units : kg2Units).filter(
      (n) => n.track === unit.track && n.id !== unit.id
    );
    const expectedChoices = choiceCountFor(unit.library_id);

    for (const act of unit.activities) {
      const a = makeRounds(unit, act, { seed: "child-1:1", neighbors });
      const b = makeRounds(unit, act, { seed: "child-1:1", neighbors });
      assert.deepEqual(a, b, `Non-deterministic rounds for ${unit.id}/${act}`);
      assert.ok(a.length >= 1, `Empty rounds for ${unit.id}/${act}`);

      for (const round of a) {
        if (round.kind === "listen_tap" || round.kind === "harakat_tap" || round.kind === "first_letter" || round.kind === "count_tap") {
          const r = round as KgListenTapRound;
          const ids = r.options.map((o) => o.id);
          const labels = r.options.map((o) => `${o.label}::${o.emoji || ""}::${o.hex || ""}`);
          assert.equal(new Set(ids).size, ids.length, `Duplicate option IDs in ${unit.id}/${act}`);
          assert.equal(new Set(labels).size, labels.length, `Duplicate option labels in ${unit.id}/${act}`);
          assert.ok(ids.includes(r.answerId), `Answer missing from options in ${unit.id}/${act}`);
          assert.ok(r.options.length <= expectedChoices);
          if (unit.items.length >= expectedChoices || neighbors.length > 0) {
            assert.equal(r.options.length, expectedChoices, `Choice count mismatch in ${unit.id}/${act}`);
          }
        } else if (round.kind === "build_word") {
          const bankChars = round.bank.map((t) => t.ch);
          for (const ch of round.targetLetters) {
            const idx = bankChars.indexOf(ch);
            assert.ok(idx !== -1, `Missing letter ${ch} in build_word bank for ${round.id}`);
            bankChars.splice(idx, 1);
          }
          assert.equal(
            new Set(round.bank.map((t) => t.tileId)).size,
            round.bank.length,
            `Duplicate tileId in ${round.id}`
          );
        } else if (round.kind === "memory") {
          const expectedPairs = unit.library_id === "lib:kg1" ? 3 : Math.min(6, unit.items.length);
          assert.equal(round.pairsCount, expectedPairs);
          assert.equal(round.cards.length, expectedPairs * 2);
          assert.equal(new Set(round.cards.map((c) => c.cardId)).size, round.cards.length);
        }
      }
    }
  }
});
