"use client";
import React, { useEffect, useState } from "react";
import { Gem, KeyRound, Map as MapIcon, Play } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AppProvider";
import { ChoiceQuestion, Feedback, WowHeader, wowGet, wowPost } from "@/components/WowShared";
import { BattleProvider } from "@/components/learn/BattleArena";

interface Island { unit_id: string; unit_name: string; subject_name: string; total: number; keys: number; done: boolean }
interface State {
  sessionId: string | null; islands: Island[];
  progress: { keys: number; total: number; pct: number; treasureReached: boolean };
  question: { id: string; prompt: string; options: string[]; subject_name?: string; unit_name?: string } | null;
  answered: number;
}

/** «خريطة كنز المراجعة»: every unit is an island; correct answers collect
 *  keys island by island until the treasure opens. */
function Inner() {
  const { activeChild } = useApp();
  const [state, setState] = useState<State | null>(null);
  const [feedback, setFeedback] = useState<{ correct: boolean; correct_answer?: string | null; explanation_ar?: string } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [lastBattle, setLastBattle] = useState<{ key: string; correct: boolean } | null>(null);
  const battleSeq = React.useRef(0);

  useEffect(() => { void wowGet("treasure-map").then((j) => j && setState(j)); }, [activeChild?.id]);

  async function start() {
    setBusy(true); setError(""); setFeedback(null); setLastBattle(null);
    const { ok, json } = await wowPost({ action: "treasure-start" });
    setBusy(false);
    if (!ok) { setError(json?.error || "مش قادر أبدأ الخريطة"); return; }
    setState(json);
  }
  async function answer(opt: string) {
    if (!state?.sessionId || !state.question || busy) return;
    setBusy(true);
    const { ok, json } = await wowPost({
      action: "treasure-answer", sessionId: state.sessionId, questionId: state.question.id, answer: opt,
    });
    setBusy(false);
    if (!ok) { setError(json?.error || "حصلت مشكلة"); return; }
    battleSeq.current += 1;
    setLastBattle({ key: `tr:${state.sessionId}:${state.question.id}:${battleSeq.current}`, correct: Boolean(json?.correct) });
    setFeedback(json); setState(json);
  }

  const playing = Boolean(state?.sessionId && state.question);
  const finished = Boolean(state?.sessionId && !state.question);
  return (
    <div className="max-w-3xl mx-auto space-y-4">
      <WowHeader Icon={MapIcon} cls="bg-[#146B5E]/12 text-[#146B5E]" featureId="treasure-map"
        title="خريطة كنز المراجعة"
        sub="كل وحدة جزيرة، وكل إجابة صح مفتاح. اجمع مفاتيح كل الجزر عشان توصل للكنز" />
      {error && <div className="rounded-2xl bg-red-50 border border-red-200 p-4 font-extrabold text-red-700">{error}</div>}

      {state && (
        <section className="tactile-card rounded-3xl p-5 space-y-4" data-testid="treasure-islands">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 font-extrabold text-[#9A6B16]">
              <KeyRound className="w-5 h-5" aria-hidden="true" /> {state.progress.keys}/{state.progress.total} مفتاح
            </span>
            <div className="flex-1 h-3.5 rounded-full bg-[#F2EADB] overflow-hidden border border-[#E4D9C8]" role="progressbar"
              aria-valuenow={state.progress.pct} aria-valuemin={0} aria-valuemax={100} aria-label="تقدم خريطة الكنز">
              <div className="h-full bg-[#E6A817] transition-all" style={{ width: `${state.progress.pct}%` }} />
            </div>
            <Gem className={`w-7 h-7 ${state.progress.treasureReached ? "text-[#146B5E]" : "text-[#C9BFA9]"}`} aria-hidden="true" />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {state.islands.map((island, i) => (
              <div key={island.unit_id}
                className={`rounded-3xl border-2 p-3.5 text-center space-y-1.5 ${island.done ? "border-[#146B5E]/50 bg-[#146B5E]/8" : "border-[#E4D9C8] bg-[#FFFDF9]"}`}>
                <div className="text-[11px] font-extrabold text-[#5C6370]">جزيرة {i + 1} • {island.subject_name}</div>
                <div className="font-extrabold text-sm leading-snug">{island.unit_name}</div>
                <div className="flex justify-center gap-1" aria-label={`${island.keys} من ${island.total} مفاتيح`}>
                  {Array.from({ length: island.total }).map((_, k) => (
                    <KeyRound key={k} className={`w-4.5 h-4.5 w-[18px] h-[18px] ${k < island.keys ? "text-[#E6A817]" : "text-[#D8CCB4]"}`} aria-hidden="true" />
                  ))}
                </div>
                {island.done && <div className="text-xs font-extrabold text-[#146B5E]">الجزيرة اتفتحت ✅</div>}
              </div>
            ))}
          </div>
          {!state.islands.length && <div className="font-bold text-[#5C6370]">لسه مفيش وحدات فيها أسئلة — اطلب من ولي الأمر يضيف دروس</div>}
        </section>
      )}

      {!playing && (
        <section className="tactile-card rounded-3xl p-6 text-center space-y-3">
          {finished && state?.progress.treasureReached ? (
            <>
              <Gem className="w-14 h-14 text-[#146B5E] mx-auto" aria-hidden="true" />
              <div className="font-extrabold text-2xl">وصلت للكنز يا بطل! 🎉</div>
              <p className="font-bold text-[#5C6370]">جمعت كل المفاتيح وراجعت كل وحداتك.</p>
            </>
          ) : finished ? (
            <>
              <div className="font-extrabold text-xl">خلصت الخريطة: {state?.progress.keys}/{state?.progress.total} مفتاح</div>
              <p className="font-bold text-[#5C6370]">الأسئلة اللي غلطت فيها راحت لمراجعة اليوم. جرّب خريطة جديدة وتجيب مفاتيح أكتر.</p>
            </>
          ) : (
            <p className="font-bold text-[#5C6370]">ابدأ رحلة المفاتيح: 3 أسئلة من كل جزيرة (وحدة).</p>
          )}
          <button type="button" onClick={() => void start()} disabled={busy} data-testid="treasure-start"
            className="tactile-btn tactile-btn-teal w-full py-4 rounded-2xl font-extrabold text-lg inline-flex items-center justify-center gap-2 disabled:opacity-50">
            <Play className="w-5 h-5" aria-hidden="true" /> {finished ? "خريطة جديدة" : "ابدأ الرحلة"}
          </button>
        </section>
      )}

      {playing && state?.question && (
        <section className="rafiq-wowfit tactile-card rounded-3xl p-4 sm:p-5 space-y-3" data-testid="treasure-question">
          <BattleProvider total={Math.max(2, state.progress.total)} setKey={`treasure:${state.sessionId}`} lastResult={lastBattle} />
          {feedback && <Feedback correct={feedback.correct} correctAnswer={feedback.correct_answer} explanation={feedback.explanation_ar} />}
          <ChoiceQuestion
            prompt={state.question.prompt} options={state.question.options}
            meta={`جزيرة ${state.question.unit_name || ""} • ${state.question.subject_name || ""}`}
            disabled={busy} onAnswer={(opt) => void answer(opt)} />
        </section>
      )}
    </div>
  );
}
export default function Page() { return <AppShell><Inner /></AppShell>; }
