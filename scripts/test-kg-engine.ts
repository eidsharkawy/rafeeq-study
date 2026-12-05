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
  validateCrossFileEmojis,
  validateKgSeed,
  type KgListenTapRound,
  type KgMatchRound,
  type KgMathMode,
  type KgMathQuizRound,
  type KgMemoryRound,
  type KgPictureQuizRound,
  type KgSeedFile,
  type KgTraceRound,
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
  assert.equal(r1.summary?.units, 35);

  const r2 = validateKgSeed(kg2Seed, kg2Raw);
  assert.equal(r2.valid, true, `kg2 errors: ${r2.errors.join("; ")}`);
  assert.equal(r2.summary?.units, 45);
});

test("seed validator rejects doctored seeds with <script>, bad counts, or duplicate emojis", () => {
  const doctoredRaw = kg1Raw.replace('"أسد"', '"<script>alert(1)</script>"');
  const doctored = JSON.parse(doctoredRaw);
  const res = validateKgSeed(doctored, doctoredRaw);
  assert.equal(res.valid, false);
  assert.ok(res.errors.some((e) => e.toLowerCase().includes("<script")));

  const shortSeed = { ...kg1Seed, units: kg1Seed.units.slice(0, 2) };
  const res2 = validateKgSeed(shortSeed);
  assert.equal(res2.valid, false);

  // Duplicate emoji across two different English words must fail
  const dupEmojiSeed = structuredClone(kg2Seed);
  const arl = dupEmojiSeed.units.find((u) => u.id === "kg2-arl-03")!;
  (arl.items[1] as { word: string; emoji: string }).word = "رمان";
  (arl.items[1] as { word: string; emoji: string }).emoji = "🍅";
  const res3 = validateKgSeed(dupEmojiSeed);
  assert.equal(res3.valid, false);
  assert.ok(res3.errors.some((e) => e.includes("Duplicate ar emoji")));
});

test("no two different words share an emoji across kg1.json and kg2.json", () => {
  const errors = validateCrossFileEmojis([kg1Seed, kg2Seed]);
  assert.deepEqual(errors, []);
});

test("all first_letter rounds exclude X and match actual word first letter", () => {
  for (const units of [kg1Units, kg2Units]) {
    for (const unit of units) {
      if (unit.track !== "ar_letters" && unit.track !== "en_letters") continue;
      const neighbors = units.filter((n) => n.track === unit.track && n.id !== unit.id);
      for (const seedIdx of ["seed-a", "seed-b", "seed-c"]) {
        const rounds = makeRounds(unit, "first_letter", {
          seed: seedIdx,
          neighbors,
        }) as KgListenTapRound[];
        assert.ok(rounds.length > 0);
        for (const r of rounds) {
          const word = r.visualFallback.word || "";
          assert.ok(word.length > 0, `Missing unmasked word in ${unit.id}/${r.id}`);
          for (const opt of r.options) {
            assert.ok(!opt.label.toUpperCase().startsWith("X "), `X leaked into ${unit.id}/${r.id}`);
          }
          const ansOpt = r.options.find((o) => o.id === r.answerId);
          assert.ok(ansOpt);
          if (unit.track === "ar_letters") {
            assert.equal(ansOpt.label, Array.from(stripTashkeel(word))[0]);
          } else {
            const firstCh = word[0]?.toUpperCase();
            assert.equal(ansOpt.label.split(/\s+/)[0]?.toUpperCase(), firstCh);
            assert.notEqual(firstCh, "X");
          }
        }
      }
    }
  }
});

test("X remains in trace, listen_tap, match, and memory labeled as ending with X", () => {
  for (const units of [kg1Units, kg2Units]) {
    const unit6 = units.find((u) => u.id.endsWith("-enl-06"))!;
    const traceRounds = makeRounds(unit6, "trace", { seed: "x-test" }) as KgTraceRound[];
    const xTrace = traceRounds.find((r) => r.glyph === "X");
    assert.ok(xTrace);
    assert.ok(xTrace.hintWord?.includes("ينتهي بحرف X"));

    const ltRounds = makeRounds(unit6, "listen_tap", { seed: "x-test" }) as KgListenTapRound[];
    const xLt = ltRounds.find((r) => r.visualFallback.label.includes("X"));
    assert.ok(xLt);
    assert.ok(xLt.visualFallback.label.includes("ينتهي بـ X"));

    const matchRounds = makeRounds(unit6, "match", { seed: "x-test" }) as KgMatchRound[];
    const xPair = matchRounds.flatMap((m) => m.pairs).find((p) => p.left.label.startsWith("X "));
    if (xPair) {
      assert.ok(xPair.right.sublabel?.includes("ينتهي بحرف X"));
    }

    if (unit6.library_id === "lib:kg2") {
      const memRounds = makeRounds(unit6, "memory", { seed: "x-test" }) as KgMemoryRound[];
      const xMem = memRounds[0].cards.find((c) => c.speakText.includes("ends with X"));
      assert.ok(xMem);
    }
  }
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
        } else if (round.kind === "picture_quiz") {
          const r = round as KgPictureQuizRound;
          const ids = r.options.map((o) => o.id);
          const labels = r.options.map((o) => `${o.label}::${o.emoji || ""}::${o.picture || ""}`);
          assert.equal(new Set(ids).size, ids.length, `Duplicate option IDs in ${unit.id}/${act}`);
          assert.equal(new Set(labels).size, labels.length, `Duplicate option labels in ${unit.id}/${act}`);
          assert.ok(ids.includes(r.answerId), `Answer missing from options in ${unit.id}/${act}`);
          if (r.subkind === "pic_tick_cross") {
            assert.deepEqual(ids, ["yes", "no"], `pic_tick_cross options mismatch in ${unit.id}`);
          } else {
            assert.ok(r.options.length <= expectedChoices && r.options.length >= 2);
            if (r.subkind === "pic_first_letter") {
              assert.ok(!r.options.some((o) => o.label.toUpperCase() === "X"), `X leaked in ${unit.id}`);
            }
          }
        } else if (round.kind === "math_quiz") {
          const r = round as KgMathQuizRound;
          const ids = r.options.map((o) => o.id);
          const labels = r.options.map((o) => o.label);
          assert.equal(new Set(ids).size, ids.length, `Duplicate math option IDs in ${unit.id}/${r.id}`);
          assert.equal(new Set(labels).size, labels.length, `Duplicate math option labels in ${unit.id}/${r.id}`);
          assert.ok(ids.includes(r.answerId), `Answer missing in ${unit.id}/${r.id}`);
          assert.ok(r.options.length >= 2 && r.options.length <= 4, `Unexpected option count in ${unit.id}/${r.id}`);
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

test("en_book units produce all 4 picture_quiz modes cleanly", () => {
  const bookUnits = [...kg1Units, ...kg2Units].filter((u) => u.track === "en_book");
  assert.equal(bookUnits.length, 8);
  for (const unit of bookUnits) {
    const neighbors = (unit.library_id === "lib:kg1" ? kg1Units : kg2Units).filter(
      (n) => n.track === unit.track && n.id !== unit.id
    );
    const rounds = makeRounds(unit, "picture_quiz", { seed: "book-check", neighbors }) as KgPictureQuizRound[];
    assert.ok(rounds.length >= 4);
    const subkinds = new Set(rounds.map((r) => r.subkind));
    assert.ok(subkinds.has("pic_to_word"), `Missing pic_to_word in ${unit.id}`);
    assert.ok(subkinds.has("word_to_pic"), `Missing word_to_pic in ${unit.id}`);
    assert.ok(subkinds.has("pic_tick_cross"), `Missing pic_tick_cross in ${unit.id}`);
    assert.ok(subkinds.has("pic_first_letter"), `Missing pic_first_letter in ${unit.id}`);
    for (const r of rounds) {
      if (r.subkind === "pic_first_letter") {
        const ans = r.options.find((o) => o.id === r.answerId);
        assert.ok(ans && ans.label.length >= 1);
        assert.ok(!r.options.some((o) => o.label.toUpperCase() === "X"));
      }
      if (r.subkind === "word_to_pic") {
        assert.ok(r.options.every((o) => Boolean(o.picture || o.emoji)));
      }
    }
  }
});

test("ar_book units produce valid picture_quiz modes and KG2 build_word rounds", () => {
  const arBookUnits = [...kg1Units, ...kg2Units].filter((u) => u.track === "ar_book");
  assert.equal(arBookUnits.length, 9);
  for (const unit of arBookUnits) {
    const neighbors = (unit.library_id === "lib:kg1" ? kg1Units : kg2Units).filter(
      (n) => n.track === unit.track && n.id !== unit.id
    );
    const pqRounds = makeRounds(unit, "picture_quiz", { seed: "ar-book-check", neighbors }) as KgPictureQuizRound[];
    assert.ok(pqRounds.length >= 4);
    const subkinds = new Set(pqRounds.map((r) => r.subkind));
    assert.ok(subkinds.has("pic_to_word"), `Missing pic_to_word in ${unit.id}`);
    assert.ok(subkinds.has("word_to_pic"), `Missing word_to_pic in ${unit.id}`);
    assert.ok(subkinds.has("pic_tick_cross"), `Missing pic_tick_cross in ${unit.id}`);
    if (unit.library_id === "lib:kg2") {
      assert.ok(subkinds.has("pic_haraka"), `Missing pic_haraka in ${unit.id}`);
      assert.ok(subkinds.has("pic_last_letter"), `Missing pic_last_letter in ${unit.id}`);
      assert.ok(subkinds.has("letter_form"), `Missing letter_form in ${unit.id}`);
      const bwRounds = makeRounds(unit, "build_word", { seed: "ar-book-bw", neighbors });
      assert.ok(bwRounds.length >= 4, `Expected build_word rounds in ${unit.id}`);
    } else {
      assert.ok(subkinds.has("pic_first_letter"), `Missing pic_first_letter in ${unit.id}`);
    }
  }
});

test("math_book units cover all 12 visual math modes cleanly", () => {
  const mathBookUnits = [...kg1Units, ...kg2Units].filter((u) => u.track === "math_book");
  assert.equal(mathBookUnits.length, 8);
  const seenModes = new Set<KgMathMode>();
  for (const unit of mathBookUnits) {
    const rounds = makeRounds(unit, "math_quiz", { seed: "math-check" }) as KgMathQuizRound[];
    assert.ok(rounds.length >= 6, `Expected >=6 rounds in ${unit.id}`);
    for (const r of rounds) {
      seenModes.add(r.mode);
      assert.ok(r.options.some((o) => o.id === r.answerId), `Answer missing in ${r.id}`);
    }
  }
  const expectedModes: KgMathMode[] = [
    "count_pic",
    "ten_frame",
    "sequence",
    "compare_groups",
    "compare_nums",
    "number_bond",
    "pic_add",
    "ordinal",
    "tall_short",
    "heavy_light",
    "bar_chart",
    "calendar",
  ];
  for (const mode of expectedModes) {
    assert.ok(seenModes.has(mode), `Missing math mode ${mode}`);
  }
});

test("compare signs keep dir=ltr, option positions vary across seeds, and picture options are unique", () => {
  const mathBookUnits = [...kg1Units, ...kg2Units].filter((u) => u.track === "math_book");
  const bookUnits = [...kg1Units, ...kg2Units].filter(
    (u) => u.track === "en_book" || u.track === "ar_book"
  );

  // 1) All > < = sign options must carry dir === "ltr"
  for (const unit of mathBookUnits) {
    const rounds = makeRounds(unit, "math_quiz", { seed: "bidi-check" }) as KgMathQuizRound[];
    for (const r of rounds) {
      if (r.mode === "compare_groups" || r.mode === "compare_nums") {
        for (const opt of r.options) {
          assert.equal(opt.dir, "ltr", `Expected dir=ltr on ${opt.label} in ${r.id}`);
        }
      }
      const pics = r.options.map((o) => o.picture).filter((p): p is string => Boolean(p));
      assert.equal(new Set(pics).size, pics.length, `Duplicate picture option in ${r.id}`);
    }
  }

  // 2) Picture quiz options never share the same picture
  for (const unit of bookUnits) {
    const neighbors = (unit.library_id === "lib:kg1" ? kg1Units : kg2Units).filter(
      (n) => n.track === unit.track && n.id !== unit.id
    );
    const rounds = makeRounds(unit, "picture_quiz", { seed: "pic-dedup", neighbors }) as KgPictureQuizRound[];
    for (const r of rounds) {
      const pics = r.options.map((o) => o.picture).filter((p): p is string => Boolean(p));
      assert.equal(new Set(pics).size, pics.length, `Duplicate picture option in ${unit.id}/${r.id}`);
    }
  }

  // 3) Across multiple seeds, answer index varies (not stuck at index 0)
  const answerPositions = new Set<number>();
  const sampleUnits = [kg2Units.find((u) => u.id === "kg2-mth-02")!, kg2Units.find((u) => u.id === "kg2-book-01")!];
  for (let i = 1; i <= 12; i++) {
    for (const u of sampleUnits) {
      const act = u.track === "math_book" ? "math_quiz" : "picture_quiz";
      const rounds = makeRounds(u, act, { seed: `seed-${i}` });
      for (const r of rounds) {
        if (r.kind === "math_quiz" || r.kind === "picture_quiz") {
          const idx = r.options.findIndex((o) => o.id === r.answerId);
          answerPositions.add(idx);
        }
      }
    }
  }
  assert.ok(answerPositions.size >= 3, `Expected varied answer positions, got ${[...answerPositions]}`);
});
