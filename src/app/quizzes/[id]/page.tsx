"use client";

import React, { use, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import confetti from "canvas-confetti";
import { ArrowLeft, ArrowRight, CalendarCheck, CheckCircle2, ClipboardCheck, Clock, Play, RotateCcw, Send, XCircle } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { RewardsCelebration } from "@/components/RewardsCelebration";
import { ChoiceQuestion } from "@/components/learn/ChoiceQuestion";
import { BattleProvider } from "@/components/learn/BattleArena";
import { MistakeExplanation } from "@/components/learn/MistakeExplanation";
import { quizDue } from "@/components/ParentQuizzesCard";
import { formatClock } from "@/lib/learn-shared";

interface RunnerQuestion {
  id: string;
  question_type: string;
  prompt: string;
  options: string[];
  unit_name: string;
}
interface ReviewRow {
  id: string;
  prompt: string;
  unit_name: string;
  given: string;
  ok: boolean;
  correct_answer: string;
  explanation_ar: string;
}
interface AttemptItem {
  attempt_no: number;
  score: number;
  total: number;
  pct: number;
  duration_sec: number;
  finished_at: string;
}
interface Assignment {
  assignment_id: string;
  title: string;
  subject_name: string;
  status: "pending" | "started" | "done";
  total: number;
  time_limit_sec: number | null;
  due_at: string | null;
  overdue: boolean;
  attempt_no?: number;
  attempts_count?: number;
  best_score?: number;
  best_pct?: number;
  attempts?: AttemptItem[];
  seconds_left?: number | null;
  answers?: Record<string, string>;
  questions?: RunnerQuestion[];
  score?: number;
  pct?: number;
  duration_sec?: number;
  late?: boolean;
  timed_out?: boolean;
  xp?: number;
  review?: ReviewRow[];
}

function Intro({ a, onStart, busy }: { a: Assignment; onStart: () => void; busy: boolean }) {
  return (
    <div className="tactile-card rounded-3xl p-6 sm:p-8 space-y-4 max-w-2xl mx-auto" data-testid="quiz-intro">
      <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#7A4FB5]/10 text-[#7A4FB5] text-xs font-bold">
        <ClipboardCheck className="w-3.5 h-3.5" /> اختبار من ولي الأمر
      </div>
      <h1 className="text-2xl font-extrabold text-[#1F242B]">{a.title}</h1>
      <div className="flex flex-wrap gap-2 text-sm font-bold text-[#5C6370]">
        <span className="px-3 py-1 rounded-full bg-[#F2EADB]">{a.subject_name}</span>
        <span className="px-3 py-1 rounded-full bg-[#F2EADB]">{a.total} سؤال</span>
        {a.time_limit_sec ? <span className="px-3 py-1 rounded-full bg-[#F2EADB] inline-flex items-center gap-1"><Clock className="w-4 h-4" /> {Math.round(a.time_limit_sec / 60)} دقيقة</span> : <span className="px-3 py-1 rounded-full bg-[#F2EADB]">من غير وقت محدد</span>}
        {a.due_at && <span className={`px-3 py-1 rounded-full ${a.overdue ? "bg-[#C93B3B]/10 text-[#C93B3B]" : "bg-[#F2EADB]"}`}>{a.overdue ? "فات الموعد (هيتسجّل متأخر)" : `آخر موعد ${quizDue(a.due_at)}`}</span>}
      </div>
      <p className="text-sm text-[#5C6370] leading-relaxed">
        {a.time_limit_sec ? "أول ما تدوس «ابدأ» العدّاد هيشتغل وماينفعش توقفه. " : ""}كل إجابة بتختارها بتتثبت وتتحسب في المعركة فوراً. بعد التسليم هتشوف درجتك وشرح كل سؤال.
      </p>
      <button type="button" onClick={onStart} disabled={busy} data-testid="quiz-start" className="tactile-btn tactile-btn-primary min-h-[52px] px-8 rounded-2xl font-extrabold inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer">
        <Play className="w-5 h-5" /> {busy ? "ثانية واحدة..." : "ابدأ الاختبار"}
      </button>
    </div>
  );
}

function Runner({ a, onDone }: { a: Assignment; onDone: (x: Assignment) => void }) {
  const questions = a.questions || [];
  const [answers, setAnswers] = useState<Record<string, string>>(a.answers || {});
  const [lockedIds, setLockedIds] = useState<Record<string, boolean>>(() => {
    const out: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(a.answers || {})) {
      if (String(v || "").trim()) out[k] = true;
    }
    return out;
  });
  const [index, setIndex] = useState(0);
  const limited = a.time_limit_sec !== null && a.seconds_left !== null && a.seconds_left !== undefined;
  const [left, setLeft] = useState(a.seconds_left ?? 0);
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [lastBattle, setLastBattle] = useState<{ key: string; correct: boolean } | null>(null);
  const sent = useRef(false);
  const answersRef = useRef(answers);
  useEffect(() => {
    answersRef.current = answers;
  }, [answers]);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const submit = useCallback(async () => {
    if (sent.current) return;
    sent.current = true;
    setSending(true);
    setFailed(false);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    const res = await fetch(`/api/quizzes/${a.assignment_id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "submit", answers: answersRef.current }),
    }).catch(() => null);
    if (res && res.ok) {
      const j = await res.json();
      onDone(j.assignment);
    } else {
      sent.current = false;
      setSending(false);
      setFailed(true);
    }
  }, [a.assignment_id, onDone]);

  useEffect(() => {
    if (!limited) return;
    const end = Date.now() + left * 1000;
    const t = setInterval(() => {
      const s = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      setLeft(s);
      if (s <= 0) {
        clearInterval(t);
        submit();
      }
    }, 500);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setAnswer = (qid: string, v: string) => {
    if (lockedIds[qid]) return;
    setAnswers((cur) => ({ ...cur, [qid]: v }));
    setLockedIds((cur) => ({ ...cur, [qid]: true }));
    void fetch(`/api/quizzes/${a.assignment_id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "check", questionId: qid, answer: v }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j?.ok) setLastBattle({ key: `q:${qid}`, correct: Boolean(j.correct) });
      })
      .catch(() => undefined);
    // answers are saved on the server as the child goes, so a closed tab or a second device resumes where they left off
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      fetch(`/api/quizzes/${a.assignment_id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "save", answers: { ...answersRef.current, [qid]: v } }),
      }).catch(() => {});
    }, 600);
  };

  const q = questions[index];
  const answered = questions.filter((x) => (answers[x.id] || "").trim()).length;
  const low = limited && left <= 60;

  return (
    <div className="rafiq-qfit" data-testid="quiz-runner">
      <div className="tactile-card rounded-2xl p-2.5 sm:p-3 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-sm font-extrabold text-[#1F242B] truncate flex items-center gap-1.5">
            <ClipboardCheck className="w-4 h-4 text-[#7A4FB5]" /> {a.title}
            {a.attempt_no && a.attempt_no > 1 && (
              <span className="px-2 py-0.5 rounded-full bg-[#7A4FB5]/12 text-[#7A4FB5] text-[11px]">
                المحاولة #{a.attempt_no}
              </span>
            )}
          </div>
          <div className="text-xs font-bold text-[#5C6370]">جاوبت {answered} من {questions.length}</div>
        </div>
        {limited && (
          <div className={`px-4 py-2 rounded-xl font-extrabold text-lg inline-flex items-center gap-2 ${low ? "bg-[#C93B3B]/12 text-[#C93B3B] animate-pulse" : "bg-[#2457A7]/10 text-[#2457A7]"}`} dir="ltr">
            <Clock className="w-5 h-5" /> {formatClock(left)}
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-1.5">
        {questions.map((x, i) => {
          const done = Boolean((answers[x.id] || "").trim());
          return (
            <button key={x.id} type="button" onClick={() => setIndex(i)} className={`w-9 h-9 rounded-xl text-xs font-extrabold border-2 cursor-pointer ${i === index ? "border-[#7A4FB5] bg-[#7A4FB5] text-[#FFFDF9]" : done ? "border-[#146B5E]/40 bg-[#146B5E]/10 text-[#146B5E]" : "border-[#E4D9C8] bg-[#FFFDF9] text-[#5C6370]"}`}>
              {i + 1}
            </button>
          );
        })}
      </div>

      <BattleProvider
        total={questions.length}
        setKey={`parent-quiz:${a.assignment_id}:${a.attempt_no || 1}`}
        lastResult={lastBattle}
      />

      {q && (
        <ChoiceQuestion
          key={q.id}
          question={q}
          value={answers[q.id] || ""}
          onChange={(v) => setAnswer(q.id, v)}
          disabled={sending || Boolean(lockedIds[q.id])}
          tag={<span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#7A4FB5]/10 text-[#7A4FB5] truncate max-w-[220px]">{q.unit_name}</span>}
        />
      )}

      <div className="rafiq-next-bar flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2">
          <button type="button" disabled={index === 0} onClick={() => setIndex((i) => i - 1)} className="tactile-btn tactile-btn-soft min-h-[48px] px-4 rounded-2xl font-bold inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"><ArrowRight className="w-4 h-4" /> السابق</button>
          <button type="button" disabled={index >= questions.length - 1} onClick={() => setIndex((i) => i + 1)} className="tactile-btn tactile-btn-soft min-h-[48px] px-4 rounded-2xl font-bold inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer">التالي <ArrowLeft className="w-4 h-4" /></button>
        </div>
        <button type="button" disabled={sending} data-testid="quiz-submit" onClick={() => (answered < questions.length ? setConfirming(true) : submit())} className="tactile-btn tactile-btn-primary min-h-[48px] px-6 rounded-2xl font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50">
          <Send className="w-4 h-4" /> {sending ? "بنصحح..." : "سلّم الاختبار"}
        </button>
      </div>
      {failed && <p role="alert" className="text-sm font-bold text-[#C93B3B]">معرفناش نسلّم الاختبار، اتأكد من النت وجرّب تاني. إجاباتك محفوظة.</p>}
      {confirming && !sending && (
        <div className="tactile-card rounded-2xl p-4 border-2 border-[#C44A20]/40 flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm font-bold text-[#1F242B]">لسه فيه {questions.length - answered} سؤال من غير إجابة. تسلّم برضه؟</span>
          <div className="flex gap-2">
            <button type="button" onClick={() => setConfirming(false)} className="tactile-btn tactile-btn-soft px-4 py-2 rounded-xl text-sm font-bold cursor-pointer">أكمّل</button>
            <button type="button" onClick={submit} className="tactile-btn tactile-btn-primary px-4 py-2 rounded-xl text-sm font-bold cursor-pointer">سلّم</button>
          </div>
        </div>
      )}
    </div>
  );
}

function Result({
  a,
  onRetake,
  retaking,
  retakeError,
}: {
  a: Assignment;
  onRetake: () => void;
  retaking: boolean;
  retakeError: string;
}) {
  const pct = a.pct || 0;
  useEffect(() => {
    if (pct >= 70) confetti({ particleCount: 80, spread: 70, origin: { y: 0.6 } });
  }, [pct]);
  const color = pct >= 85 ? "#146B5E" : pct >= 60 ? "#9A6B16" : "#C93B3B";
  const review = a.review || [];
  const wrong = review.filter((r) => !r.ok);
  const attempts = a.attempts || [];
  return (
    <div className="space-y-5" data-testid="quiz-result">
      <RewardsCelebration delayMs={1500} />
      <section className="tactile-card rounded-3xl p-6 sm:p-8 grid grid-cols-1 sm:grid-cols-3 gap-5 items-center">
        <div className="sm:col-span-2 space-y-2">
          <div className="text-xs font-bold text-[#7A4FB5]">نتيجة الاختبار</div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-[#1F242B]">{a.title}</h1>
          <p className="text-sm text-[#5C6370]">{pct >= 85 ? "ممتاز! 🌟 ولي أمرك هيفرح بيك" : pct >= 60 ? "كويس، راجع الأسئلة اللي غلطت فيها تحت وهتبقى ممتاز" : "محتاج مراجعة شوية، شوف الشرح تحت وجرّب تعيد الاختبار تاني"}</p>
          <div className="flex flex-wrap gap-2 text-xs font-bold text-[#5C6370] pt-1">
            <span className="px-2.5 py-1 rounded-full bg-[#F2EADB] inline-flex items-center gap-1"><Clock className="w-3.5 h-3.5" /> {formatClock(a.duration_sec || 0)}</span>
            <span className="px-2.5 py-1 rounded-full bg-[#9A6B16]/12 text-[#9A6B16]">+{a.xp || 0} XP</span>
            {attempts.length > 1 && (
              <>
                <span className="px-2.5 py-1 rounded-full bg-[#7A4FB5]/12 text-[#7A4FB5]">المحاولة #{attempts.length}</span>
                <span className="px-2.5 py-1 rounded-full bg-[#146B5E]/12 text-[#146B5E]">أفضل درجة: {a.best_score}/{a.total} ({a.best_pct}%)</span>
              </>
            )}
            {a.late && <span className="px-2.5 py-1 rounded-full bg-[#C93B3B]/10 text-[#C93B3B]">اتسلّم متأخر</span>}
            {a.timed_out && <span className="px-2.5 py-1 rounded-full bg-[#C93B3B]/10 text-[#C93B3B]">الوقت خلص</span>}
          </div>
          <div className="pt-2 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onRetake}
              disabled={retaking}
              data-testid="quiz-retake"
              className="tactile-btn tactile-btn-primary min-h-[48px] px-6 rounded-2xl font-extrabold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <RotateCcw className="w-4 h-4" /> {retaking ? "بنجهّز محاولة جديدة..." : "إعادة الاختبار"}
            </button>
          </div>
          {retakeError && <p role="alert" className="text-xs font-bold text-[#C93B3B]">{retakeError}</p>}
        </div>
        <div className="mx-auto w-32 h-32 rounded-full flex flex-col items-center justify-center border-[10px]" style={{ borderColor: color }}>
          <div className="text-3xl font-extrabold" style={{ color }}>{pct}%</div>
          <div className="text-xs font-bold text-[#5C6370]">{a.score}/{a.total}</div>
        </div>
      </section>

      {attempts.length > 1 && (
        <section className="tactile-card rounded-3xl p-4 sm:p-5 space-y-2">
          <h2 className="text-sm font-extrabold text-[#1F242B]">سجل محاولاتك ({attempts.length})</h2>
          <div className="flex flex-wrap gap-2">
            {attempts.map((att) => (
              <span
                key={att.attempt_no}
                className="px-3 py-1.5 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] text-xs font-bold text-[#1F242B]"
              >
                المحاولة {att.attempt_no}: {att.score}/{att.total} ({att.pct}%)
              </span>
            ))}
          </div>
        </section>
      )}

      <section className="tactile-card rounded-3xl p-5 sm:p-6 space-y-3">
        <h2 className="font-extrabold text-[#1F242B]">الأسئلة والشرح</h2>
        {wrong.length === 0 && <p className="text-sm font-bold text-[#146B5E]">كل إجاباتك صح! 🎉 ده شرح الأسئلة لو حبيت تراجعه:</p>}
        {review.map((r, i) => (
          <div key={r.id} className={`p-4 rounded-2xl border space-y-1.5 text-sm ${r.ok ? "bg-[#146B5E]/6 border-[#146B5E]/25" : "bg-[#FAF6EE] border-[#E4D9C8]"}`} data-testid={r.ok ? "quiz-review-ok" : "quiz-review-wrong"}>
            <div className="text-[11px] font-bold text-[#5C6370]">{i + 1}. {r.unit_name}</div>
            <div className="font-bold text-[#1F242B] leading-relaxed">{r.prompt}</div>
            {r.ok ? (
              <div className="flex items-start gap-1.5 text-[#146B5E] font-bold"><CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" /> إجابتك صح: {r.correct_answer}</div>
            ) : (
              <>
                <div className="flex items-start gap-1.5 text-[#C93B3B] font-bold"><XCircle className="w-4 h-4 mt-0.5 shrink-0" /> إجابتك: {r.given || "ما جاوبتش"}</div>
                <div className="flex items-start gap-1.5 text-[#146B5E] font-bold"><CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" /> الصح: {r.correct_answer}</div>
              </>
            )}
            {!r.ok && r.given ? (
              <MistakeExplanation kind="parent_quiz_question" id={r.id} chosen={r.given} fallbackCorrect={r.correct_answer} />
            ) : (
              r.explanation_ar && <div className="text-[#5C6370] leading-relaxed">{r.explanation_ar}</div>
            )}
          </div>
        ))}
      </section>

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={onRetake} disabled={retaking} className="tactile-btn tactile-btn-primary min-h-[44px] px-5 rounded-2xl font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"><RotateCcw className="w-4 h-4" /> إعادة الاختبار</button>
        <Link href="/quizzes" className="tactile-btn tactile-btn-soft min-h-[44px] px-5 rounded-2xl font-bold inline-flex items-center gap-2"><CalendarCheck className="w-4 h-4" /> اختباراتي</Link>
        <Link href="/" className="tactile-btn tactile-btn-soft min-h-[44px] px-5 rounded-2xl font-bold inline-flex items-center">مذاكرتي</Link>
      </div>
    </div>
  );
}

export default function QuizPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [a, setA] = useState<Assignment | null>(null);
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [startError, setStartError] = useState("");
  const [retakeError, setRetakeError] = useState("");

  useEffect(() => {
    fetch(`/api/quizzes/${id}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("x"))))
      .then((j) => setA(j.assignment))
      .catch(() => setMissing(true));
  }, [id]);

  const start = async () => {
    setBusy(true);
    setStartError("");
    const res = await fetch(`/api/quizzes/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "start" }) }).catch(() => null);
    const j = res ? await res.json().catch(() => ({})) : {};
    setBusy(false);
    if (!res || !res.ok) return setStartError(j.error || "معرفناش نبدأ الاختبار، جرّب تاني");
    setA(j.assignment);
  };

  const retake = async () => {
    setBusy(true);
    setRetakeError("");
    const res = await fetch(`/api/quizzes/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "retake" }) }).catch(() => null);
    const j = res ? await res.json().catch(() => ({})) : {};
    setBusy(false);
    if (!res || !res.ok) return setRetakeError(j.error || "معرفناش نجهّز محاولة جديدة، جرّب تاني");
    setA(j.assignment);
  };

  return (
    <AppShell>
      {missing ? (
        <div className="tactile-card rounded-3xl p-8 text-center space-y-3">
          <div className="font-extrabold text-[#1F242B]">الاختبار ده مش موجود</div>
          <Link href="/quizzes" className="tactile-btn tactile-btn-primary inline-flex px-5 py-2.5 rounded-xl text-sm font-bold">اختباراتي</Link>
        </div>
      ) : !a ? (
        <div className="h-64 rounded-3xl bg-[#F2EADB] animate-pulse" />
      ) : a.status === "done" ? (
        <Result a={a} onRetake={retake} retaking={busy} retakeError={retakeError} />
      ) : a.status === "started" ? (
        <Runner key={`${a.assignment_id}-${a.attempt_no || 1}`} a={a} onDone={setA} />
      ) : (
        <>
          <Intro a={a} onStart={start} busy={busy} />
          {startError && <p role="alert" className="text-sm font-bold text-[#C93B3B] text-center mt-3">{startError}</p>}
        </>
      )}
    </AppShell>
  );
}
