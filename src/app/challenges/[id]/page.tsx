"use client";

import React, { use, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import confetti from "canvas-confetti";
import { ArrowLeft, ArrowRight, CheckCircle2, Send, Swords, XCircle, Play } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AppProvider";
import { RewardsCelebration } from "@/components/RewardsCelebration";
import { ChoiceQuestion } from "@/components/learn/ChoiceQuestion";
import { BattleProvider } from "@/components/learn/BattleArena";
import { MistakeExplanation } from "@/components/learn/MistakeExplanation";
import { QuizRunner, type RunnerAnswer } from "@/components/times/QuizRunner";
import { formatClock, type PublicQuestion } from "@/lib/learn-shared";
import type { Fact } from "@/lib/times-content";

type Started =
  | { id: string; kind: "grade"; title: string; questions: PublicQuestion[]; saved_answers?: Record<string, string>; resumed_answered?: number; active_sec?: number }
  | { id: string; kind: "times"; title: string; facts: Fact[]; seconds: number; saved_answers?: RunnerAnswer[]; seconds_left?: number };

interface Result {
  score: number;
  total: number;
  points: number;
  duration_sec: number;
  xp: number;
  details: Array<Record<string, unknown>>;
}

export default function ChallengeRunPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { refreshState } = useApp();
  const [data, setData] = useState<Started | null>(null);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [index, setIndex] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [sending, setSending] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [lockedIds, setLockedIds] = useState<Record<string, boolean>>({});
  const [lastBattle, setLastBattle] = useState<{ key: string; correct: boolean } | null>(null);
  const startedAt = useRef(0);

  const start = async () => {
    const res = await fetch(`/api/learn/challenges/${id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "start" }),
    }).catch(() => null);
    const j = res ? await res.json().catch(() => ({})) : {};
    if (!res || !res.ok) {
      setError(j.error || "معرفناش نبدأ التحدي");
      return;
    }
    setData(j);
    if (j.kind === "grade" && j.saved_answers) {
      // Restore answers saved on the server (locked, as when first chosen).
      setAnswers(j.saved_answers);
      const locked: Record<string, boolean> = {};
      for (const k of Object.keys(j.saved_answers)) locked[k] = true;
      setLockedIds(locked);
      const firstOpen = (j.questions as PublicQuestion[]).findIndex((q) => !j.saved_answers[q.id]);
      setIndex(firstOpen === -1 ? Math.max(0, j.questions.length - 1) : firstOpen);
    }
    setReady(true);
    // Continue the active-time clock from where the earlier session left it.
    startedAt.current = Date.now() - Math.max(0, Number(j.active_sec || 0)) * 1000;
  };

  useEffect(() => {
    if (!ready || data?.kind !== "grade" || result) return;
    const t = setInterval(() => setElapsed(Math.round((Date.now() - startedAt.current) / 1000)), 500);
    return () => clearInterval(t);
  }, [ready, data?.kind, result]);

  const submit = useCallback(
    async (payload: unknown) => {
      setSending(true);
      const res = await fetch(`/api/learn/challenges/${id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "submit", answers: payload }),
      }).catch(() => null);
      const j = res ? await res.json().catch(() => ({})) : {};
      setSending(false);
      if (!res || !res.ok) {
        setError(j.error || "معرفناش نسجل النتيجة");
        return;
      }
      setResult(j);
      refreshState();
      if (j.total && j.score / j.total >= 0.6) confetti({ particleCount: 90, spread: 70, origin: { y: 0.6 } });
    },
    [id, refreshState]
  );

  const onTimesFinish = useCallback((list: RunnerAnswer[]) => submit(list), [submit]);

  let body: React.ReactNode;
  if (error) {
    body = (
      <div className="tactile-card rounded-3xl p-8 text-center space-y-3">
        <div className="font-extrabold text-[#1F242B]">{error}</div>
        <Link href="/challenges" className="tactile-btn tactile-btn-primary inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold"><Swords className="w-4 h-4" aria-hidden="true" /> التحديات</Link>
      </div>
    );
  } else if (result) {
    const isGrade = data?.kind === "grade";
    body = (
      <div className="space-y-4" data-testid="challenge-result">
        <RewardsCelebration delayMs={1200} />
        <div className="tactile-card rounded-3xl p-6 sm:p-8 text-center space-y-3">
          <div className="w-16 h-16 mx-auto rounded-3xl bg-[#9A6B16]/12 text-[#9A6B16] flex items-center justify-center"><Swords className="w-8 h-8" aria-hidden="true" /></div>
          <h2 className="text-2xl font-extrabold text-[#1F242B]">خلصت التحدي!</h2>
          <div className="flex flex-wrap justify-center gap-3">
            <div className="px-4 py-3 rounded-2xl bg-[#9A6B16]/10 border border-[#9A6B16]/25">
              <div className="text-2xl font-extrabold text-[#9A6B16]">{result.points}</div>
              <div className="text-xs font-bold text-[#5C6370]">نقطة تحدي</div>
            </div>
            <div className="px-4 py-3 rounded-2xl bg-[#146B5E]/10 border border-[#146B5E]/25">
              <div className="text-2xl font-extrabold text-[#146B5E]">{result.score}/{isGrade ? result.total : result.details.length}</div>
              <div className="text-xs font-bold text-[#5C6370]">صح</div>
            </div>
            <div className="px-4 py-3 rounded-2xl bg-[#2457A7]/10 border border-[#2457A7]/25">
              <div className="text-2xl font-extrabold text-[#2457A7]">+{result.xp}</div>
              <div className="text-xs font-bold text-[#5C6370]">XP</div>
            </div>
          </div>
          <p className="text-sm text-[#5C6370]">شوف ترتيبك في العيلة، والنتيجة النهائية بتطلع آخر الأسبوع.</p>
          <Link href="/challenges" className="tactile-btn tactile-btn-primary inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-sm font-bold">
            الترتيب <ArrowLeft className="w-4 h-4" />
          </Link>
        </div>
        {isGrade && (
          <div className="tactile-card rounded-3xl p-5 space-y-2">
            {result.details.map((d, i) => (
              <div key={String(d.id)} className="p-3 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] text-sm space-y-1">
                <div className="font-bold text-[#1F242B]">{i + 1}. {String(d.prompt)}</div>
                {d.ok ? (
                  <div className="text-[#146B5E] font-bold flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4" /> {String(d.correct_answer)}</div>
                ) : (
                  <>
                    <div className="text-[#C93B3B] font-bold flex items-center gap-1.5"><XCircle className="w-4 h-4" /> {String(d.given || "ما جاوبتش")}</div>
                    <div className="text-[#146B5E] font-bold">الصح: {String(d.correct_answer)}</div>
                    {d.given ? (
                      <MistakeExplanation kind="question" id={String(d.id)} chosen={String(d.given)} fallbackCorrect={String(d.correct_answer)} />
                    ) : null}
                  </>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  } else if (!ready || !data) {
    body = (
      <div className="tactile-card rounded-3xl p-8 text-center space-y-4 max-w-xl mx-auto">
        <Swords className="w-12 h-12 text-[#9A6B16] mx-auto" />
        <h2 className="text-xl font-extrabold text-[#1F242B]">جاهز؟</h2>
        <p className="text-sm text-[#5C6370] leading-relaxed">عندك محاولة واحدة بس النهارده، والوقت بيبدأ أول ما تضغط. ركّز وخد نفس عميق 💪</p>
        <button type="button" onClick={start} data-testid="start-challenge" className="tactile-btn tactile-btn-primary min-h-[48px] px-8 rounded-2xl font-bold cursor-pointer inline-flex items-center gap-2">
          <Play className="w-5 h-5" aria-hidden="true" /> يلا نبدأ
        </button>
      </div>
    );
  } else if (data.kind === "times") {
    body = (
      <div className="max-w-md mx-auto space-y-3" data-testid="times-challenge">
        <div className="text-center font-extrabold text-[#1F242B]">{data.title}</div>
        <QuizRunner facts={data.facts} timeLimitSec={data.seconds} showCorrection={false} onFinish={onTimesFinish} />
        {sending && <div className="text-center text-sm font-bold text-[#5C6370]">بنحسب نقطك...</div>}
      </div>
    );
  } else {
    const q = data.questions[index];
    const answered = data.questions.filter((x) => answers[x.id]).length;
    const last = index >= data.questions.length - 1;
    const checkAnswerForBattle = (questionId: string, given: string) => {
      if (!given.trim()) return;
      void fetch(`/api/learn/challenges/${id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "check", questionId, answer: given }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => {
          if (j?.ok) setLastBattle({ key: `chal:${questionId}`, correct: Boolean(j.correct) });
        })
        .catch(() => undefined);
    };
    body = (
      <div className="rafiq-qfit max-w-2xl mx-auto" data-testid="grade-challenge">
        <div className="flex items-center justify-between text-xs font-bold text-[#5C6370]">
          <span>{data.title} • سؤال {index + 1} من {data.questions.length}</span>
          <span dir="ltr" className="px-3 py-1 rounded-lg bg-[#2457A7]/10 text-[#2457A7] text-sm">{formatClock(elapsed)}</span>
        </div>
        <div className="h-2.5 rounded-full bg-[#F2EADB] border border-[#E4D9C8] overflow-hidden">
          <div className="h-full bg-[#9A6B16] transition-all" style={{ width: `${Math.round((answered / data.questions.length) * 100)}%` }} />
        </div>
        {Boolean(data.resumed_answered) && (
          <div className="rounded-2xl bg-[#2457A7]/10 border border-[#2457A7]/25 px-4 py-3 text-sm font-bold text-[#1F242B]" data-testid="challenge-resume-banner">
            إنت بدأت التحدي ده قبل كده وجاوبت {data.resumed_answered} من {data.questions.length}، فبنكمّل من سؤال {Math.min(data.questions.length, (data.resumed_answered || 0) + 1)}. تقدر ترجع بزر «السابق» تشوف إجاباتك اللي فاتت، وهي مقفولة زي ما اخترتها.
          </div>
        )}
        <BattleProvider total={data.questions.length} setKey={`challenge:${data.id}`} lastResult={lastBattle} />
        {q && (
          <ChoiceQuestion
            key={q.id}
            question={q}
            value={answers[q.id] || ""}
            disabled={sending || Boolean(lockedIds[q.id])}
            onChange={(v) => setAnswers((a) => ({ ...a, [q.id]: v }))}
          />
        )}
        <div className="rafiq-next-bar flex justify-between gap-3">
          {index > 0 ? (
            <button
              type="button"
              onClick={() => setIndex((i) => Math.max(0, i - 1))}
              data-testid="prev-challenge-question"
              className="tactile-btn min-h-[48px] px-5 rounded-2xl font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <ArrowRight className="w-4 h-4" /> السابق
            </button>
          ) : (
            <span />
          )}
          {last ? (
            <button
              type="button"
              disabled={sending}
              onClick={() => {
                if (q && answers[q.id] && !lockedIds[q.id]) {
                  setLockedIds((l) => ({ ...l, [q.id]: true }));
                  checkAnswerForBattle(q.id, answers[q.id]);
                }
                void submit(answers);
              }}
              data-testid="submit-challenge"
              className="tactile-btn tactile-btn-primary min-h-[48px] px-6 rounded-2xl font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Send className="w-4 h-4" /> {sending ? "بنحسب..." : "سلّم التحدي"}
            </button>
          ) : (
            <button
              type="button"
              disabled={!answers[q?.id || ""]}
              onClick={() => {
                if (q && answers[q.id] && !lockedIds[q.id]) {
                  setLockedIds((l) => ({ ...l, [q.id]: true }));
                  checkAnswerForBattle(q.id, answers[q.id]);
                }
                setIndex((i) => i + 1);
              }}
              className="tactile-btn tactile-btn-primary min-h-[48px] px-6 rounded-2xl font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-45"
            >
              اللي بعده <ArrowLeft className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    );
  }

  return <AppShell>{body}</AppShell>;
}
