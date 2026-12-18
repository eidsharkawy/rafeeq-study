"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Delete } from "lucide-react";
import { factAnswer, type Fact } from "@/lib/times-content";
import { RafiqFace } from "../learn/RafiqFace";
import { BattleProvider } from "../learn/BattleArena";

export interface RunnerAnswer {
  a: number;
  b: number;
  given: number | null;
  ms: number;
}

interface Props {
  /** Questions in order. For a timed run, supply a long list; the run ends when time is up. */
  facts: Fact[];
  /** Total seconds for the whole run (speed challenge). Omit for untimed. */
  timeLimitSec?: number;
  /** Show the correct answer for a moment after a mistake. */
  showCorrection?: boolean;
  onFinish: (answers: RunnerAnswer[]) => void;
  /** Answers already saved on the server (resume where the child left off). */
  initialAnswers?: RunnerAnswer[];
  /** Called with the full answer list after each answer (server save). */
  onAnswer?: (answers: RunnerAnswer[]) => void;
  /** Seconds left from the server clock when resuming a timed run. */
  initialSecondsLeft?: number;
}

const KEYS = ["7", "8", "9", "4", "5", "6", "1", "2", "3"];

export function QuizRunner({ facts, timeLimitSec, showCorrection = true, onFinish, initialAnswers, onAnswer, initialSecondsLeft }: Props) {
  const [index, setIndex] = useState(() => Math.min(initialAnswers?.length || 0, Math.max(0, facts.length - 1)));
  const [typed, setTyped] = useState("");
  const [flash, setFlash] = useState<"" | "ok" | "bad">("");
  const [lastBattle, setLastBattle] = useState<{ key: string; correct: boolean } | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(initialSecondsLeft ?? timeLimitSec ?? 0);
  const [startedAt, setStartedAt] = useState(() => Date.now());
  const answers = useRef<RunnerAnswer[]>(initialAnswers ? [...initialAnswers] : []);
  const [correctCount, setCorrectCount] = useState(
    () => (initialAnswers || []).filter((a) => a.given === a.a * a.b).length
  );
  const locked = useRef(false);
  const finished = useRef(false);
  const typedRef = useRef("");
  const setTypedBoth = (v: string) => {
    typedRef.current = v;
    setTyped(v);
  };

  const finish = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    onFinish(answers.current);
  }, [onFinish]);

  useEffect(() => {
    // Resumed with every fact already answered (submit had failed): finish now.
    if (initialAnswers && facts.length > 0 && initialAnswers.length >= facts.length) finish();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!timeLimitSec) return;
    const end = Date.now() + (initialSecondsLeft ?? timeLimitSec) * 1000;
    const timer = setInterval(() => {
      const left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      setSecondsLeft(left);
      if (left <= 0) {
        clearInterval(timer);
        finish();
      }
    }, 200);
    return () => clearInterval(timer);
  }, [timeLimitSec, initialSecondsLeft, finish]);

  const current = facts[index];
  const expectedLen = current ? String(factAnswer(current)).length : 0;

  const submit = useCallback(
    (value: string) => {
      if (!current || locked.current || finished.current) return;
      locked.current = true;
      const given = value === "" ? null : Number(value);
      const ms = Date.now() - startedAt;
      answers.current.push({ a: current.a, b: current.b, given, ms });
      if (given === current.a * current.b) setCorrectCount((c) => c + 1);
      onAnswer?.([...answers.current]);
      const correct = given === factAnswer(current);
      setFlash(correct ? "ok" : "bad");
      setLastBattle({ key: `tt:${index}:${current.a}x${current.b}`, correct });
      const delay = correct ? 220 : showCorrection ? 1100 : 300;
      setTimeout(() => {
        if (finished.current) return;
        const next = index + 1;
        setFlash("");
        setTypedBoth("");
        locked.current = false;
        if (next >= facts.length) {
          finish();
          return;
        }
        setIndex(next);
        setStartedAt(Date.now());
      }, delay);
    },
    [current, facts.length, finish, index, showCorrection, onAnswer, startedAt]
  );

  const press = useCallback(
    (digit: string) => {
      if (locked.current || finished.current) return;
      if (typedRef.current.length >= 3) return;
      const next = typedRef.current + digit;
      setTypedBoth(next);
      if (next.length >= expectedLen) submit(next);
    },
    [expectedLen, submit]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^[0-9]$/.test(e.key)) press(e.key);
      else if (e.key === "Backspace" && !locked.current) setTypedBoth(typedRef.current.slice(0, -1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [press]);

  if (!current) return null;

  const progress = timeLimitSec ? (secondsLeft / timeLimitSec) * 100 : (index / facts.length) * 100;

  return (
    <div className="rafiq-qfit max-w-md mx-auto w-full" data-testid="times-quiz">
      <BattleProvider
        total={facts.length}
        setKey={`times:${timeLimitSec || "p"}:${facts.map((f) => `${f.a}x${f.b}`).join(",")}`}
        lastResult={lastBattle}
      />
      <div className="flex items-center justify-between text-xs font-bold text-[#5C6370]">
        {timeLimitSec ? (
          <span data-testid="times-timer" className="text-base text-[#C44A20]">⏱ {secondsLeft}</span>
        ) : (
          <span>
            سؤال {index + 1} من {facts.length}
          </span>
        )}
        {timeLimitSec ? (
          <span data-testid="times-score">صح: {correctCount}</span>
        ) : null}
      </div>
      <div className="h-2 rounded-full bg-[#F2EADB] overflow-hidden border border-[#E4D9C8]">
        <div className="h-full bg-[#146B5E] transition-all duration-200" style={{ width: `${progress}%` }} />
      </div>

      <div
        className={`rafiq-times-card tactile-card rounded-3xl p-6 text-center transition-colors ${
          flash === "ok" ? "bg-[#146B5E]/15" : flash === "bad" ? "bg-[#C93B3B]/10" : ""
        }`}
      >
        <RafiqFace mood={flash === "ok" ? "happy" : flash === "bad" ? "sad" : "thinking"} className="rafiq-times-face mx-auto block w-16 sm:w-20" />
        <div dir="ltr" className="text-5xl sm:text-6xl font-extrabold text-[#1F242B] tabular-nums" data-testid="times-question">
          {current.a} × {current.b} = {flash === "bad" && showCorrection ? (
            <span className="text-[#146B5E]">{factAnswer(current)}</span>
          ) : (
            <span className="text-[#C44A20]">{typed || "؟"}</span>
          )}
        </div>
        <div className="h-5 mt-2 text-sm font-bold">
          {flash === "ok" && <span className="text-[#146B5E]">صح! ✅</span>}
          {flash === "bad" && <span className="text-[#C93B3B]">الإجابة الصح {factAnswer(current)}</span>}
        </div>
      </div>

      <div dir="ltr" className="grid grid-cols-3 gap-2.5">
        {KEYS.map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => press(k)}
            className="tactile-btn tactile-btn-soft min-h-[56px] rounded-2xl text-2xl font-extrabold cursor-pointer"
          >
            {k}
          </button>
        ))}
        <button
          type="button"
          onClick={() => !locked.current && setTypedBoth(typedRef.current.slice(0, -1))}
          className="tactile-btn tactile-btn-soft min-h-[56px] rounded-2xl inline-flex items-center justify-center cursor-pointer"
          aria-label="مسح"
        >
          <Delete className="w-6 h-6" />
        </button>
        <button
          type="button"
          onClick={() => press("0")}
          className="tactile-btn tactile-btn-soft min-h-[56px] rounded-2xl text-2xl font-extrabold cursor-pointer"
        >
          0
        </button>
        <button
          type="button"
          onClick={() => typed && submit(typed)}
          className="tactile-btn tactile-btn-teal min-h-[56px] rounded-2xl text-base font-extrabold cursor-pointer"
        >
          تم
        </button>
      </div>
    </div>
  );
}
