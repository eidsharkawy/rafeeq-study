"use client";
import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Award, ClipboardList, Clock, Printer, Send } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AppProvider";
import { WowHeader } from "@/components/WowShared";
import { BattleProvider } from "@/components/learn/BattleArena";
import { formatClock } from "@/lib/learn-shared";
import { simulatorGrade } from "@/lib/wow-core";

interface Subject { id: string; name: string; questions: number }
interface Q { id: string; prompt: string; options: string[] }
interface Exam { id: string; title: string; total: number; time_limit_sec: number; questions?: Q[]; seconds_left?: number; answers?: Record<string, string>; status?: string }
interface Result {
  score: number; total: number; duration_sec: number;
  report: { pct: number; xp: number; timedOut?: boolean;
    units: Array<{ id: string; name: string; correct: number; total: number; pct: number }>;
    review?: Array<{ id: string; prompt: string; given: string; correct_answer: string; explanation_ar: string; correct: boolean }> };
}

/**
 * «امتحان محاكي كامل بالوقت»: a full school-style paper — every question on
 * one sheet, one countdown for the whole paper, instant marking, per-unit
 * grades and a printable certificate. Built on the existing mock-exam engine
 * (real questions from the child's subjects, answer sheet at /exam/[id]).
 */
function Inner() {
  const { activeChild } = useApp();
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [defaults, setDefaults] = useState<{ count: number; secondsPerQuestion: number; gradeLevel: string } | null>(null);
  const [exam, setExam] = useState<Exam | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [left, setLeft] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [lastBattle, setLastBattle] = useState<{ key: string; correct: boolean } | null>(null);
  const submittedRef = useRef(false);
  const answersRef = useRef(answers);
  useEffect(() => {
    answersRef.current = answers;
  }, [answers]);

  useEffect(() => {
    fetch("/api/learn/exam", { cache: "no-store" }).then((r) => r.json()).then((j) => {
      setSubjects(j.subjects || []); setDefaults(j.defaults || null);
    }).catch(() => {});
  }, [activeChild?.id]);

  // Resume an unfinished simulator paper after closing/reopening: answers
  // are saved on the server as the child goes.
  useEffect(() => {
    if (!activeChild?.id || exam || result) return;
    let savedId = "";
    try { savedId = localStorage.getItem(`rafeeq-sim-exam-${activeChild.id}`) || ""; } catch { savedId = ""; }
    if (!savedId) return;
    fetch(`/api/learn/exam/${savedId}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!j?.exam) return;
        if (j.exam.status === "done") {
          try { localStorage.removeItem(`rafeeq-sim-exam-${activeChild.id}`); } catch { /* ignore */ }
          return;
        }
        if (!j.exam.questions?.length) return;
        submittedRef.current = false;
        setAnswers(j.exam.answers || {});
        setExam(j.exam);
        setLeft(j.exam.seconds_left ?? j.exam.time_limit_sec);
      })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeChild?.id]);

  const activeChildId = activeChild?.id;
  const submit = useCallback(async () => {
    if (!exam || submittedRef.current) return;
    submittedRef.current = true;
    setBusy(true);
    const res = await fetch(`/api/learn/exam/${exam.id}`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ answers: answersRef.current, submission_key: `exam-submit-${exam.id}` }),
    }).catch(() => null);
    const j = await res?.json().catch(() => null);
    setBusy(false);
    if (j?.exam) {
      setResult(j.exam as Result);
      try { localStorage.removeItem(`rafeeq-sim-exam-${activeChildId || ""}`); } catch { /* ignore */ }
    } else {
      // Allow retrying: a failed submit must not lock the paper forever.
      // Answers are saved on the server, so the retry grades them all.
      submittedRef.current = false;
      setError(j?.error || "حصلت مشكلة في التسليم — جرّب تاني");
    }
  }, [exam, activeChildId]);

  useEffect(() => {
    if (!exam || result) return;
    const t = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, [exam, result]);
  useEffect(() => {
    if (exam && !result && left === 0) void submit();
  }, [left, exam, result, submit]);

  async function start(subject: Subject) {
    setBusy(true); setError(""); setResult(null); setAnswers({}); setLastBattle(null);
    submittedRef.current = false;
    const count = Math.min(subject.questions, Math.max(10, (defaults?.count || 10) * 2));
    const res = await fetch("/api/learn/exam", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ subject_id: subject.id, unit_ids: [], count, seconds_per_question: defaults?.secondsPerQuestion || 60 }),
    }).catch(() => null);
    const j = await res?.json().catch(() => null);
    if (!res?.ok || !j?.id) { setBusy(false); setError(j?.error || "مش قادر أجهز الامتحان"); return; }
    const got = await fetch(`/api/learn/exam/${j.id}`, { cache: "no-store" }).then((r) => r.json()).catch(() => null);
    setBusy(false);
    if (!got?.exam?.questions?.length) { setError("الامتحان فاضي — جرّب مادة تانية"); return; }
    try { localStorage.setItem(`rafeeq-sim-exam-${activeChild?.id || ""}`, j.id); } catch { /* ignore */ }
    setAnswers(got.exam.answers || {});
    setExam(got.exam);
    setLeft(got.exam.seconds_left ?? got.exam.time_limit_sec);
  }

  const answered = exam?.questions?.filter((q) => answers[q.id]).length || 0;
  const grade = result ? simulatorGrade(result.report.pct) : null;

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <div className="print:hidden">
        <WowHeader Icon={ClipboardList} cls="bg-[#7A4FB5]/12 text-[#7A4FB5]" featureId="exam-simulator"
          title="امتحان محاكي كامل بالوقت"
          sub="ورقة امتحان كاملة زي المدرسة: كل الأسئلة قدامك، مؤقت واحد للورقة كلها، تصحيح فوري وشهادة" />
      </div>
      {error && <div className="rounded-2xl bg-red-50 border border-red-200 p-4 font-extrabold text-red-700 print:hidden">{error}</div>}

      {!exam && !result && (
        <section className="tactile-card rounded-3xl p-5 space-y-3">
          <h2 className="font-extrabold">اختار المادة وابدأ المحاكي:</h2>
          {defaults && (
            <p className="text-sm font-bold text-[#5C6370]">
              على مستوى {defaults.gradeLevel || "صفك"}: حوالي {Math.max(10, defaults.count * 2)} سؤال، {defaults.secondsPerQuestion} ثانية لكل سؤال.
            </p>
          )}
          <div className="grid sm:grid-cols-2 gap-2">
            {subjects.map((s) => (
              <button key={s.id} type="button" disabled={busy} onClick={() => void start(s)}
                className="rounded-2xl border-2 border-[#E4D9C8] bg-white p-4 font-extrabold text-right min-h-[56px] hover:border-[#7A4FB5] disabled:opacity-50">
                {s.name} <span className="text-xs text-[#5C6370]">({s.questions} سؤال متاح)</span>
              </button>
            ))}
          </div>
          {!subjects.length && <div className="font-bold text-[#5C6370]">مفيش مادة فيها أسئلة كفاية لسه</div>}
        </section>
      )}

      {exam && !result && (
        <>
          <div className="sticky top-[68px] z-30 tactile-card rounded-3xl px-4 py-3 flex items-center gap-3 print:hidden" data-testid="simulator-timer">
            <span className={`inline-flex items-center gap-1.5 font-extrabold text-lg ${left <= 60 ? "text-[#C93B3B]" : "text-[#1F242B]"}`}>
              <Clock className="w-5 h-5" aria-hidden="true" /> {formatClock(left)}
            </span>
            <span className="text-sm font-bold text-[#5C6370]">جاوبت {answered} من {exam.total}</span>
            <div className="flex-1 h-2.5 rounded-full bg-[#F2EADB] overflow-hidden">
              <div className="h-full bg-[#7A4FB5] transition-all" style={{ width: `${exam.total ? (answered / exam.total) * 100 : 0}%` }} />
            </div>
          </div>
          <BattleProvider total={exam.total} setKey={`exam-sim:${exam.id}`} lastResult={lastBattle} />
          <section className="tactile-card rounded-3xl p-4 sm:p-6 space-y-5" data-testid="simulator-paper">
            <div className="text-center space-y-1 border-b-2 border-dashed border-[#E4D9C8] pb-4">
              <div className="font-extrabold text-xl">{exam.title}</div>
              <div className="text-sm font-bold text-[#5C6370]">
                {activeChild?.name ? `الطالب: ${activeChild.name} • ` : ""}الدرجة الكلية: {exam.total} • الوقت: {Math.round(exam.time_limit_sec / 60)} دقيقة
              </div>
            </div>
            {(exam.questions || []).map((q, i) => (
              <div key={q.id} className="space-y-2.5">
                <div className="font-extrabold text-[#1F242B] leading-relaxed">
                  <span className="inline-flex w-7 h-7 rounded-full bg-[#7A4FB5] text-white items-center justify-center text-sm ml-2">{i + 1}</span>
                  {q.prompt}
                </div>
                <div className="grid sm:grid-cols-2 gap-2">
                  {q.options.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      disabled={busy || Boolean(answers[q.id])}
                      onClick={() => {
                        if (answers[q.id]) return;
                        setAnswers((a) => ({ ...a, [q.id]: opt }));
                        void fetch(`/api/learn/exam/${exam.id}`, {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ action: "check", questionId: q.id, answer: opt }),
                        })
                          .then((r) => (r.ok ? r.json() : null))
                          .then((j) => {
                            if (j?.ok) setLastBattle({ key: `sim:${q.id}`, correct: Boolean(j.correct) });
                          })
                          .catch(() => undefined);
                      }}
                      aria-pressed={answers[q.id] === opt}
                      className={`rounded-2xl border-2 p-3.5 font-bold text-right min-h-[48px] disabled:cursor-default ${answers[q.id] === opt ? "border-[#7A4FB5] bg-[#7A4FB5]/10 text-[#7A4FB5]" : "border-[#E4D9C8] bg-white hover:border-[#7A4FB5]/50"}`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>
            ))}
            <button type="button" disabled={busy} onClick={() => void submit()} data-testid="simulator-submit"
              className="rafiq-next-sticky tactile-btn tactile-btn-teal w-full py-4 rounded-2xl font-extrabold text-lg inline-flex items-center justify-center gap-2 disabled:opacity-50 print:hidden shadow-lg">
              <Send className="w-5 h-5" aria-hidden="true" />
              {busy ? "بنصحح…" : `سلّم الورقة (${answered}/${exam.total} متجاوب)`}
            </button>
          </section>
        </>
      )}

      {result && grade && (
        <div className="space-y-5" data-testid="simulator-result">
          <section className="tactile-card rounded-3xl p-6 sm:p-8 text-center space-y-3 border-4 border-[#E6A817]/60">
            <Award className="w-14 h-14 text-[#E6A817] mx-auto" aria-hidden="true" />
            <div className="text-sm font-extrabold text-[#9A6B16]">شهادة امتحان محاكي</div>
            <div className="text-2xl sm:text-3xl font-extrabold">{activeChild?.name || "بطل رفيق"}</div>
            <div className="font-bold text-[#5C6370]">{exam?.title}</div>
            <div className="text-5xl font-extrabold text-[#146B5E]">{result.report.pct}%</div>
            <div className="font-extrabold text-lg">التقدير: {grade.label} — {result.score} من {result.total}</div>
            <p className="font-bold text-[#5C6370]">{grade.message}</p>
            <div className="text-sm font-bold text-[#5C6370]">
              الوقت: {formatClock(result.duration_sec)} • +{result.report.xp} XP
              {result.report.timedOut ? " • الوقت خلص وسلمت تلقائياً" : ""}
            </div>
            <div className="flex flex-wrap justify-center gap-2 print:hidden">
              <button type="button" onClick={() => window.print()}
                className="tactile-btn px-5 py-2.5 rounded-xl font-extrabold inline-flex items-center gap-2 bg-[#2457A7] text-white min-h-[44px]">
                <Printer className="w-4 h-4" aria-hidden="true" /> اطبع الشهادة
              </button>
              {exam && (
                <Link href={`/exam/${exam.id}`} className="tactile-btn tactile-btn-soft px-5 py-2.5 rounded-xl font-extrabold inline-flex items-center min-h-[44px]">
                  ورقة الإجابة والتصحيح
                </Link>
              )}
              <button type="button" onClick={() => { setExam(null); setResult(null); }}
                className="tactile-btn tactile-btn-teal px-5 py-2.5 rounded-xl font-extrabold min-h-[44px]">محاكي جديد</button>
            </div>
          </section>
          <section className="tactile-card rounded-3xl p-5 space-y-2.5 print:hidden">
            <h2 className="font-extrabold">درجتك في كل وحدة</h2>
            {result.report.units.map((u) => (
              <div key={u.id} className="space-y-1">
                <div className="flex justify-between text-sm font-bold"><span>{u.name}</span><span>{u.correct}/{u.total} • {u.pct}%</span></div>
                <div className="h-3 rounded-full bg-[#F2EADB] overflow-hidden">
                  <div className="h-full bg-[#146B5E]" style={{ width: `${Math.max(4, u.pct)}%` }} />
                </div>
              </div>
            ))}
          </section>
        </div>
      )}
    </div>
  );
}
export default function Page() { return <AppShell><Inner /></AppShell>; }
