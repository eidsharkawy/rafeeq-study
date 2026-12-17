"use client";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Landmark, NotebookPen } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AppProvider";
import { ChoiceQuestion, Feedback, WowHeader, wowGet, wowPost } from "@/components/WowShared";
import { BattleProvider } from "@/components/learn/BattleArena";

interface Item {
  source_question_id: string; subject_name: string; lesson_name: string;
  prompt: string; options: string[]; kind: string; note: string; streak: number; mastered: boolean;
}
interface State { openMistakes: number; masteredCount: number; items: Item[] }

/** «بنك أسئلة ذكي من أخطاء الطالب»: similar questions to the ones he got
 *  wrong (new numbers recomputed, or a sibling from the same lesson) until
 *  3 correct in a row master the idea. */
function Inner() {
  const { activeChild } = useApp();
  const [state, setState] = useState<State | null>(null);
  const [idx, setIdx] = useState(0);
  const [feedback, setFeedback] = useState<{ correct: boolean; correct_answer?: string; mastered?: boolean; streak?: number } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [lastBattle, setLastBattle] = useState<{ key: string; correct: boolean } | null>(null);
  const answerSeq = React.useRef(0);

  useEffect(() => { void wowGet("smart-bank").then((j) => j && setState(j)); }, [activeChild?.id]);

  const item = state?.items[Math.min(idx, Math.max(0, state.items.length - 1))];

  async function answer(opt: string) {
    if (!item || busy) return;
    setBusy(true);
    const { ok, json } = await wowPost({ action: "smart-bank-answer", sourceQuestionId: item.source_question_id, answer: opt });
    setBusy(false);
    if (!ok) { setError(json?.error || "حصلت مشكلة"); return; }
    answerSeq.current += 1;
    setLastBattle({ key: `sb:${item.source_question_id}:${answerSeq.current}`, correct: Boolean(json?.correct) });
    setFeedback(json); setState(json);
  }

  return (
    <div className="smart-bank-page max-w-6xl mx-auto space-y-2 pb-[84px] xl:pb-2">
      <WowHeader Icon={Landmark} cls="bg-[#2457A7]/10 text-[#2457A7]" featureId="smart-bank"
        title="بنك أسئلة ذكي من أخطائك"
        sub="أسئلة شبه اللي غلطت فيها بأرقام وكلمات مختلفة، لحد ما تجيب 3 صح ورا بعض وتتقنها" />
      {error && <div className="rounded-2xl bg-red-50 border border-red-200 p-4 font-extrabold text-red-700">{error}</div>}

      {state && (
        <div className="smart-bank-stats flex flex-nowrap overflow-x-auto gap-2 text-xs font-extrabold">
          <span className="whitespace-nowrap px-2.5 py-1 rounded-full bg-[#C44A20]/10 text-[#C44A20]">أخطاء مفتوحة: {state.openMistakes}</span>
          <span className="whitespace-nowrap px-2.5 py-1 rounded-full bg-[#146B5E]/10 text-[#146B5E]">أفكار أتقنتها من البنك: {state.masteredCount}</span>
        </div>
      )}

      {state && !state.items.length && (
        <section className="tactile-card rounded-3xl p-8 text-center space-y-3 max-w-2xl mx-auto w-full">
          <div className="font-extrabold text-xl">دفتر أخطائك فاضي 🎉</div>
          <p className="font-bold text-[#5C6370]">مفيش أخطاء مفتوحة دلوقتي. لما تغلط في سؤال، البنك هيعملك أسئلة شبهه هنا.</p>
          <Link href="/mistakes" className="tactile-btn tactile-btn-soft inline-flex items-center gap-2 px-5 py-2.5 rounded-xl font-extrabold min-h-[44px]">
            <NotebookPen className="w-4 h-4" aria-hidden="true" /> دفتر الأخطاء
          </Link>
        </section>
      )}

      {state && item && (
        <section className="smart-bank-layout tactile-card rounded-3xl p-3 sm:p-4" data-testid="smart-bank-item">
          <div className="sb-battle min-w-0">
            <BattleProvider
              total={Math.max(3, state.items.length * 3)}
              setKey={`smart-bank:${state.items.map((i) => i.source_question_id).join(",")}`}
              lastResult={lastBattle}
            />
          </div>
          <label className="sb-select block min-w-0">
            <span className="sr-only">اختار المادة / الغلطة</span>
            <select
              aria-label="اختار المادة / الغلطة"
              data-testid="smart-bank-subject-select"
              value={Math.min(idx, state.items.length - 1)}
              onChange={(e) => { setIdx(Number(e.target.value)); setFeedback(null); }}
              className="w-full min-h-[44px] rounded-2xl border-2 border-[#E4D9C8] bg-[#FAF6EE] px-3 py-2 font-extrabold text-[#1F242B] outline-none focus:border-[#2457A7]"
            >
              {state.items.map((it, i) => (
                <option key={it.source_question_id} value={i}>
                  {it.subject_name} • {it.lesson_name} • سلسلة {it.streak}/3
                </option>
              ))}
            </select>
          </label>
          <div className="sb-note smart-bank-note rounded-2xl bg-[#2457A7]/8 px-3 py-2 text-[13px] font-bold text-[#2457A7]">{item.note}</div>
          <div className="sb-question min-w-0">
            <ChoiceQuestion
              prompt={item.prompt} options={item.options}
              disabled={busy} onAnswer={(opt) => void answer(opt)} />
          </div>
          {feedback && (
            <div className="sb-feedback min-w-0">
              <Feedback correct={feedback.correct} correctAnswer={feedback.correct_answer}
                explanation={feedback.mastered ? "أتقنت الفكرة دي! 3 صح ورا بعض 🎉" : feedback.correct ? `سلسلتك بقت ${feedback.streak}/3 — كمّل!` : "السلسلة اتصفرت، بس الفكرة هتثبت مع التكرار"} />
            </div>
          )}
          {feedback && (
            <button type="button" data-testid="smart-bank-next"
              onClick={() => { setIdx((v) => (v + 1) % state.items.length); setFeedback(null); }}
              className="sb-next tactile-btn tactile-btn-primary w-full min-h-[48px] rounded-2xl font-extrabold">
              التالي
            </button>
          )}
        </section>
      )}
    </div>
  );
}
export default function Page() { return <AppShell><Inner /></AppShell>; }
