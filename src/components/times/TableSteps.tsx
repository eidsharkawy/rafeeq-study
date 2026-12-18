"use client";

import React, { useMemo, useRef, useState } from "react";
import { Check, Pause, Play, RotateCcw, Volume2 } from "lucide-react";
import {
  buildBlankRows,
  buildPatternQuestions,
  factAnswer,
  patternTip,
  shuffle,
  tableFacts,
  type Fact,
} from "@/lib/times-content";
import { speakFact, timesPost } from "@/lib/times-client";
import { stopSpeaking } from "@/lib/tts";

interface StepProps {
  n: number;
  onDone: () => Promise<void> | void;
}

function DoneButton({ onClick, label = "خلّصت الخطوة، كمّل", disabled = false }: { onClick: () => void; label?: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      data-testid="step-done"
      className="tactile-btn tactile-btn-primary w-full min-h-[48px] rounded-2xl text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
    >
      <Check className="w-4 h-4" />
      <span>{label}</span>
    </button>
  );
}

/** Step 1: see and hear the whole table. */
export function StepSeeHear({ n, onDone }: StepProps) {
  const facts = useMemo(() => tableFacts(n), [n]);
  const [playing, setPlaying] = useState(false);
  const [active, setActive] = useState(-1);
  const stop = useRef(false);

  const playAll = () => {
    stop.current = false;
    setPlaying(true);
    const run = (i: number) => {
      if (stop.current || i >= facts.length) {
        setPlaying(false);
        setActive(-1);
        return;
      }
      setActive(i);
      speakFact(facts[i], () => setTimeout(() => run(i + 1), 250));
    };
    run(0);
  };
  const stopAll = () => {
    stop.current = true;
    stopSpeaking();
    setPlaying(false);
    setActive(-1);
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-[#5C6370] font-bold">بص على جدول {n} واسمعه. اضغط على أي سطر عشان تسمعه لوحده.</p>
      <button
        type="button"
        onClick={playing ? stopAll : playAll}
        className="tactile-btn tactile-btn-teal min-h-[48px] px-5 rounded-2xl text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer"
      >
        {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
        <span>{playing ? "إيقاف" : "اسمع الجدول كله"}</span>
      </button>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2" data-testid="times-table-rows">
        {facts.map((f, i) => (
          <button
            key={f.b}
            type="button"
            onClick={() => {
              stopAll();
              speakFact(f);
            }}
            dir="ltr"
            className={`min-h-[48px] rounded-2xl border-2 px-4 flex items-center justify-between text-xl font-extrabold tabular-nums cursor-pointer ${
              active === i ? "border-[#C44A20] bg-[#C44A20]/10" : "border-[#E4D9C8] bg-[#FFFDF9]"
            }`}
          >
            <span>
              {f.a} × {f.b} = <span className="text-[#146B5E]">{factAnswer(f)}</span>
            </span>
            <Volume2 className="w-4 h-4 text-[#2457A7]" />
          </button>
        ))}
      </div>
      <DoneButton onClick={() => { stopAll(); void onDone(); }} />
    </div>
  );
}

/** Step 2: find the pattern. Questions repeat until answered correctly. */
export function StepPattern({ n, onDone }: StepProps) {
  const questions = useMemo(() => buildPatternQuestions(n), [n]);
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<string | number | null>(null);
  const [wrongPicks, setWrongPicks] = useState<Array<string | number>>([]);
  const q = questions[index];
  const solved = picked !== null && picked === q?.answer;

  const choose = (opt: string | number) => {
    if (solved) return;
    if (opt === q.answer) setPicked(opt);
    else setWrongPicks((w) => [...w, opt]);
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-[#146B5E]/10 border border-[#146B5E]/30 p-3.5 text-sm font-bold text-[#146B5E]" data-testid="pattern-tip">
        💡 {patternTip(n)}
      </div>
      <div className="text-xs font-bold text-[#5C6370]">سؤال {index + 1} من {questions.length}</div>
      <div className="tactile-card rounded-3xl p-5 space-y-4">
        <h3 className="text-lg font-extrabold text-[#1F242B] leading-relaxed" data-testid="pattern-prompt">{q.prompt}</h3>
        <div className="grid grid-cols-2 gap-2.5">
          {(q.options as Array<string | number>).map((opt) => {
            const isRight = solved && opt === q.answer;
            const isWrong = wrongPicks.includes(opt);
            return (
              <button
                key={String(opt)}
                type="button"
                onClick={() => choose(opt)}
                disabled={isWrong || solved}
                className={`min-h-[52px] rounded-2xl border-2 text-lg font-extrabold cursor-pointer ${
                  isRight
                    ? "border-[#146B5E] bg-[#146B5E]/15 text-[#146B5E]"
                    : isWrong
                      ? "border-[#C93B3B]/40 bg-[#C93B3B]/10 text-[#C93B3B] opacity-70"
                      : "border-[#E4D9C8] bg-[#FFFDF9] text-[#1F242B]"
                }`}
              >
                {opt}
              </button>
            );
          })}
        </div>
        {solved && <p className="text-sm font-bold text-[#146B5E]">صح! {q.explain}</p>}
      </div>
      {solved &&
        (index + 1 < questions.length ? (
          <button
            type="button"
            onClick={() => {
              setIndex(index + 1);
              setPicked(null);
              setWrongPicks([]);
            }}
            className="tactile-btn tactile-btn-primary w-full min-h-[48px] rounded-2xl text-sm font-extrabold cursor-pointer"
          >
            السؤال اللي بعده
          </button>
        ) : (
          <DoneButton onClick={() => void onDone()} />
        ))}
    </div>
  );
}

/** Step 3: fill in the blanks of the table. */
export function StepBlanks({ n, onDone }: StepProps) {
  const rows = useMemo(() => buildBlankRows(), []);
  const [values, setValues] = useState<Record<number, string>>({});
  const [bad, setBad] = useState<Record<number, boolean>>({});
  const [checked, setChecked] = useState(false);
  const [allRight, setAllRight] = useState(false);
  const firstTry = useRef(false);
  const [started] = useState(() => Date.now());

  const check = async () => {
    const wrong: Record<number, boolean> = {};
    const answers = rows.map((r) => {
      const typed = values[r.b] ?? "";
      const num = typed === "" ? null : Number(typed);
      const expected = r.hide === "product" ? n * r.b : r.b;
      if (num === null || num !== expected) wrong[r.b] = true;
      // Always report as the product so the server grades the same fact.
      const given = num === null ? null : r.hide === "product" ? num : num * n;
      return { a: n, b: r.b, given, ms: Math.max(250, Math.round((Date.now() - started) / rows.length)) };
    });
    setBad(wrong);
    setChecked(true);
    if (!firstTry.current) {
      firstTry.current = true;
      await timesPost({ action: "practice", answers });
    }
    if (Object.keys(wrong).length === 0) setAllRight(true);
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-[#5C6370] font-bold">املا الفراغات في جدول {n} وبعدين اضغط «تحقق».</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2" data-testid="blank-rows">
        {rows.map((r) => (
          <div
            key={r.b}
            dir="ltr"
            className={`min-h-[52px] rounded-2xl border-2 px-3 flex items-center gap-2 text-xl font-extrabold tabular-nums ${
              checked && bad[r.b] ? "border-[#C93B3B] bg-[#C93B3B]/10" : checked ? "border-[#146B5E]/50 bg-[#146B5E]/8" : "border-[#E4D9C8] bg-[#FFFDF9]"
            }`}
          >
            <span>{n} ×</span>
            {r.hide === "multiplier" ? (
              <input
                inputMode="numeric"
                maxLength={2}
                value={values[r.b] ?? ""}
                onChange={(e) => setValues({ ...values, [r.b]: e.target.value.replace(/\D/g, "") })}
                data-testid={`blank-${r.b}`}
                aria-label={`المضروب فيه في صف ${r.b}`}
                className="w-14 h-10 rounded-xl border border-[#E4D9C8] bg-white text-center text-xl"
              />
            ) : (
              <span>{r.b}</span>
            )}
            <span>=</span>
            {r.hide === "product" ? (
              <input
                inputMode="numeric"
                maxLength={3}
                value={values[r.b] ?? ""}
                onChange={(e) => setValues({ ...values, [r.b]: e.target.value.replace(/\D/g, "") })}
                data-testid={`blank-${r.b}`}
                aria-label={`الناتج في صف ${r.b}`}
                className="w-16 h-10 rounded-xl border border-[#E4D9C8] bg-white text-center text-xl"
              />
            ) : (
              <span>{n * r.b}</span>
            )}
          </div>
        ))}
      </div>
      {checked && !allRight && <p className="text-sm font-bold text-[#C93B3B]">فيه خانات غلط (باللون الأحمر). صحّحها وجرّب تاني.</p>}
      {allRight ? (
        <DoneButton onClick={() => void onDone()} />
      ) : (
        <button
          type="button"
          onClick={() => void check()}
          data-testid="blank-check"
          className="tactile-btn tactile-btn-teal w-full min-h-[48px] rounded-2xl text-sm font-extrabold cursor-pointer"
        >
          تحقق
        </button>
      )}
    </div>
  );
}

/** Step 4: shuffled flashcards. Cards you miss come back at the end. */
export function StepFlashcards({ n, onDone }: StepProps) {
  const [deck, setDeck] = useState<Fact[]>(() => shuffle(tableFacts(n)));
  const [flipped, setFlipped] = useState(false);
  const [known, setKnown] = useState(0);
  const missed = useRef<Fact[]>([]);
  const reported = useRef(false);
  const total = 12;
  const card = deck[0];

  const next = async (knew: boolean) => {
    if (!card) return;
    if (!knew) {
      missed.current.push(card);
      setDeck((d) => [...d.slice(1), d[0]]);
    } else {
      setKnown((k) => k + 1);
      setDeck((d) => d.slice(1));
    }
    setFlipped(false);
  };

  const finished = deck.length === 0;
  const report = async () => {
    if (!reported.current && missed.current.length > 0) {
      reported.current = true;
      await timesPost({
        action: "practice",
        answers: missed.current.map((f) => ({ a: f.a, b: f.b, given: null, ms: 3000 })),
      });
    }
    await onDone();
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-[#5C6370] font-bold">اضغط على الكارت عشان تشوف الإجابة. اللي مش حافظه هيرجع تاني في الآخر.</p>
      <div className="text-xs font-bold text-[#5C6370]">حفظت {known} من {total}</div>
      {finished ? (
        <div className="tactile-card rounded-3xl p-6 text-center space-y-3">
          <div className="text-4xl">🎉</div>
          <p className="font-extrabold text-[#1F242B]">خلّصت كل الكروت!</p>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => {
            setFlipped(!flipped);
            if (!flipped) speakFact(card);
          }}
          data-testid="flashcard"
          dir="ltr"
          className="tactile-card w-full rounded-3xl min-h-[180px] p-6 text-5xl font-extrabold tabular-nums cursor-pointer"
        >
          {card.a} × {card.b} = {flipped ? <span className="text-[#146B5E]">{factAnswer(card)}</span> : <span className="text-[#C44A20]">؟</span>}
        </button>
      )}
      {!finished && flipped && (
        <div className="grid grid-cols-2 gap-3">
          <button type="button" onClick={() => void next(false)} data-testid="card-again" className="tactile-btn tactile-btn-soft min-h-[48px] rounded-2xl text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer">
            <RotateCcw className="w-4 h-4" />
            <span>لسه بتعلّم</span>
          </button>
          <button type="button" onClick={() => void next(true)} data-testid="card-known" className="tactile-btn tactile-btn-teal min-h-[48px] rounded-2xl text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer">
            <Check className="w-4 h-4" />
            <span>عرفتها</span>
          </button>
        </div>
      )}
      {finished && <DoneButton onClick={() => void report()} />}
    </div>
  );
}
