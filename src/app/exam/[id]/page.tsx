"use client";

import React, { use, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import confetti from "canvas-confetti";
import { AlertTriangle, ArrowLeft, ArrowRight, CalendarCheck, CheckCircle2, ClipboardList, Clock, Send, Target, XCircle } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { RewardsCelebration } from "@/components/RewardsCelebration";
import { ChoiceQuestion } from "@/components/learn/ChoiceQuestion";
import { RafiqFace } from "@/components/learn/RafiqFace";
import { MistakeExplanation } from "@/components/learn/MistakeExplanation";
import { shouldAutoSubmitMockExam } from "@/lib/mock-exam-core";
import { formatClock } from "@/lib/learn-shared";
import type { ExamReport, PublicExamQuestion } from "@/lib/learning";

interface ExamPayload {
  id: string;
  title: string;
  status: "active" | "done";
  total: number;
  time_limit_sec: number;
  started_at: string;
  units: Array<{ id: string; name: string }>;
  questions?: PublicExamQuestion[];
  seconds_left?: number;
  score?: number;
  duration_sec?: number;
  report?: ExamReport;
}

function Report({ exam }: { exam: ExamPayload }) {
  const r = exam.report!;
  useEffect(() => {
    if (r.pct >= 70) confetti({ particleCount: 80, spread: 70, origin: { y: 0.6 } });
  }, [r.pct]);
  const tone = r.pct >= 85 ? "#146B5E" : r.pct >= 60 ? "#9A6B16" : "#C93B3B";
  return (
    <div className="space-y-5" data-testid="exam-report">
      <RewardsCelebration delayMs={1500} />
      <section className="tactile-card rounded-3xl p-6 sm:p-8 grid grid-cols-1 sm:grid-cols-3 gap-5 items-center">
        <div className="sm:col-span-2 space-y-1.5">
          <RafiqFace mood={r.pct >= 60 ? "happy" : "sad"} feedback={false} className="w-16 shrink-0 sm:w-20" />
          <div className="text-xs font-bold text-[#7A4FB5]">نتيجة الامتحان</div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-[#1F242B]">{exam.title}</h1>
          <p className="text-sm text-[#5C6370]">
            {r.pct >= 85 ? "ممتاز! إنت جاهز للامتحان 🌟" : r.pct >= 60 ? "كويس، ركّز على الوحدات اللي تحت دي وهتبقى ممتاز" : "محتاج مراجعة شوية، ابدأ بالوحدات الضعيفة"}
          </p>
          <div className="flex flex-wrap gap-2 text-xs font-bold text-[#5C6370] pt-1">
            <span className="px-2.5 py-1 rounded-full bg-[#F2EADB] inline-flex items-center gap-1"><Clock className="w-3.5 h-3.5" /> {formatClock(exam.duration_sec || 0)}</span>
            <span className="px-2.5 py-1 rounded-full bg-[#9A6B16]/12 text-[#9A6B16]">+{r.xp} XP</span>
            {r.timedOut && <span className="px-2.5 py-1 rounded-full bg-[#C93B3B]/10 text-[#C93B3B]">الوقت خلص</span>}
          </div>
        </div>
        <div className="mx-auto w-32 h-32 rounded-full flex flex-col items-center justify-center border-[10px]" style={{ borderColor: tone }}>
          <div className="text-3xl font-extrabold" style={{ color: tone }}>{r.pct}%</div>
          <div className="text-xs font-bold text-[#5C6370]">{exam.score}/{exam.total}</div>
        </div>
      </section>

      <section className="tactile-card rounded-3xl p-5 sm:p-6 space-y-3">
        <h2 className="font-extrabold text-[#1F242B] flex items-center gap-2"><Target className="w-5 h-5 text-[#2457A7]" /> درجتك في كل وحدة</h2>
        <div className="space-y-2.5">
          {r.units.map((u) => {
            const c = u.pct >= 85 ? "#146B5E" : u.pct >= 70 ? "#9A6B16" : "#C93B3B";
            return (
              <div key={u.id} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-sm font-bold">
                  <span className="text-[#1F242B] truncate">{u.name}</span>
                  <span style={{ color: c }}>{u.correct}/{u.total} • {u.pct}%</span>
                </div>
                <div className="h-3 rounded-full bg-[#F2EADB] border border-[#E4D9C8] overflow-hidden">
                  <div className="h-full rounded-full" style={{ width: `${Math.max(4, u.pct)}%`, background: c }} />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {(r.weakUnits.length > 0 || r.wrong.length > 0) && (
        <section className="tactile-card rounded-3xl p-5 sm:p-6 space-y-3 border-2 border-[#C93B3B]/20">
          <h2 className="font-extrabold text-[#1F242B] flex items-center gap-2"><AlertTriangle className="w-5 h-5 text-[#C93B3B]" /> نقط الضعف</h2>
          {r.weakUnits.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {r.weakUnits.map((u) => (
                <Link key={u.id} href={`/folder/${u.id}`} className="px-3 py-2 rounded-xl bg-[#C93B3B]/8 border border-[#C93B3B]/25 text-sm font-bold text-[#1F242B] hover:border-[#C93B3B]">
                  {u.name} <span className="text-[#C93B3B]">({u.pct}%)</span> ←
                </Link>
              ))}
            </div>
          ) : (
            <p className="text-sm text-[#5C6370]">مفيش وحدة أقل من ٧٠٪، بس فيه أسئلة غلطت فيها تحت.</p>
          )}
          {r.wrong.length > 0 && (
            <Link
              href={`/daily-review?exam=${exam.id}`}
              data-testid="review-wrong"
              className="tactile-btn tactile-btn-primary min-h-[48px] px-5 rounded-2xl font-bold inline-flex items-center gap-2"
            >
              <CalendarCheck className="w-4 h-4" /> راجع الـ{r.wrong.length} أسئلة اللي غلطت فيها
            </Link>
          )}
          <p className="text-xs text-[#5C6370]">الأسئلة دي اتضافت كمان لـ«مراجعة اليوم» علشان ترجعلك لحد ما تثبت.</p>
        </section>
      )}

      {(r.review?.length || r.wrong.length) > 0 && (
        <section className="tactile-card rounded-3xl p-5 sm:p-6 space-y-3" data-testid="exam-review">
          <h2 className="font-extrabold text-[#1F242B]">مراجعة كل سؤال</h2>
          {(r.review?.length
            ? r.review
            : r.wrong.map((w) => ({ ...w, correct: false }))
          ).map((w, i) => (
            <div
              key={w.id}
              className={`p-4 rounded-2xl border space-y-1.5 text-sm ${
                w.correct ? "bg-[#146B5E]/5 border-[#146B5E]/25" : "bg-[#FAF6EE] border-[#E4D9C8]"
              }`}
            >
              <div className="text-[11px] font-bold text-[#5C6370] flex items-center justify-between gap-2">
                <span>{i + 1}. {w.unit_name}</span>
                <span className={w.correct ? "text-[#146B5E]" : "text-[#C93B3B]"}>{w.correct ? "صح ✓" : "غلط ✗"}</span>
              </div>
              <div className="font-bold text-[#1F242B] leading-relaxed">{w.prompt}</div>
              {w.correct ? (
                <div className="flex items-start gap-1.5 text-[#146B5E] font-bold"><CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" /> إجابتك: {w.given}</div>
              ) : (
                <>
                  <div className="flex items-start gap-1.5 text-[#C93B3B] font-bold"><XCircle className="w-4 h-4 mt-0.5 shrink-0" /> إجابتك: {w.given || "ما جاوبتش"}</div>
                  <div className="flex items-start gap-1.5 text-[#146B5E] font-bold"><CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" /> الصح: {w.correct_answer}</div>
                </>
              )}
              {!w.correct && w.given ? (
                <MistakeExplanation kind="question" id={w.id} chosen={w.given} fallbackCorrect={w.correct_answer} />
              ) : (
                w.explanation_ar && <div className="text-[#5C6370] leading-relaxed">{w.explanation_ar}</div>
              )}
            </div>
          ))}
        </section>
      )}

      <div className="flex flex-wrap gap-2">
        <Link href="/exam" className="tactile-btn tactile-btn-soft min-h-[44px] px-5 rounded-2xl font-bold inline-flex items-center">امتحان جديد</Link>
        <Link href="/" className="tactile-btn tactile-btn-soft min-h-[44px] px-5 rounded-2xl font-bold inline-flex items-center">مذاكرتي</Link>
      </div>
    </div>
  );
}

function Runner({ exam, onDone }: { exam: ExamPayload; onDone: (e: ExamPayload) => void }) {
  const storeKey = `rafeeq-exam-${exam.id}`;
  const questions = exam.questions || [];
  const [answers, setAnswers] = useState<Record<string, string>>(() => {
    try {
      return JSON.parse(localStorage.getItem(storeKey) || "{}");
    } catch {
      return {};
    }
  });
  const [index, setIndex] = useState(0);
  const [left, setLeft] = useState(exam.seconds_left ?? exam.time_limit_sec);
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);
  const sent = useRef(false);
  const answersRef = useRef(answers);
  answersRef.current = answers;

  const submit = useCallback(async () => {
    if (sent.current) return;
    sent.current = true;
    setSending(true);
    const res = await fetch(`/api/learn/exam/${exam.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ answers: answersRef.current }),
    }).catch(() => null);
    if (res && res.ok) {
      const j = await res.json();
      localStorage.removeItem(storeKey);
      onDone(j.exam);
    } else {
      sent.current = false;
      setSending(false);
    }
  }, [exam.id, onDone, storeKey]);

  useEffect(() => {
    const end = Date.now() + left * 1000;
    const t = setInterval(() => {
      const s = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      setLeft(s);
      if (shouldAutoSubmitMockExam(s, sent.current)) {
        clearInterval(t);
        submit();
      }
    }, 500);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setAnswer = (qid: string, v: string) => {
    setAnswers((a) => {
      const n = { ...a, [qid]: v };
      try {
        localStorage.setItem(storeKey, JSON.stringify(n));
      } catch {}
      return n;
    });
  };

  const q = questions[index];
  const answered = questions.filter((x) => (answers[x.id] || "").trim()).length;
  const unitName = new Map(exam.units.map((u) => [u.id, u.name]));
  const low = left <= 60;

  return (
    <div className="space-y-4" data-testid="exam-runner">
      <div className="sticky top-[72px] z-20 tactile-card rounded-2xl p-3 sm:p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-sm font-extrabold text-[#1F242B] truncate flex items-center gap-1.5"><ClipboardList className="w-4 h-4 text-[#7A4FB5]" /> {exam.title}</div>
          <div className="text-xs font-bold text-[#5C6370]">جاوبت {answered} من {questions.length}</div>
        </div>
        <div className={`px-4 py-2 rounded-xl font-extrabold text-lg inline-flex items-center gap-2 ${low ? "bg-[#C93B3B]/12 text-[#C93B3B] animate-pulse" : "bg-[#2457A7]/10 text-[#2457A7]"}`} dir="ltr">
          <Clock className="w-5 h-5" /> {formatClock(left)}
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {questions.map((x, i) => {
          const done = Boolean((answers[x.id] || "").trim());
          return (
            <button
              key={x.id}
              type="button"
              onClick={() => setIndex(i)}
              className={`w-9 h-9 rounded-xl text-xs font-extrabold border-2 cursor-pointer ${
                i === index ? "border-[#7A4FB5] bg-[#7A4FB5] text-[#FFFDF9]" : done ? "border-[#146B5E]/40 bg-[#146B5E]/10 text-[#146B5E]" : "border-[#E4D9C8] bg-[#FFFDF9] text-[#5C6370]"
              }`}
            >
              {i + 1}
            </button>
          );
        })}
      </div>

      {q && (
        <ChoiceQuestion
          key={q.id}
          question={q}
          value={answers[q.id] || ""}
          onChange={(v) => setAnswer(q.id, v)}
          disabled={sending}
          tag={<span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#7A4FB5]/10 text-[#7A4FB5] truncate max-w-[220px]">{unitName.get(q.unit_id) || ""}</span>}
        />
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2">
          <button type="button" disabled={index === 0} onClick={() => setIndex((i) => i - 1)} className="tactile-btn tactile-btn-soft min-h-[48px] px-4 rounded-2xl font-bold inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer">
            <ArrowRight className="w-4 h-4" /> السابق
          </button>
          <button type="button" disabled={index >= questions.length - 1} onClick={() => setIndex((i) => i + 1)} className="tactile-btn tactile-btn-soft min-h-[48px] px-4 rounded-2xl font-bold inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer">
            التالي <ArrowLeft className="w-4 h-4" />
          </button>
        </div>
        <button
          type="button"
          disabled={sending}
          data-testid="submit-exam"
          onClick={() => (answered < questions.length ? setConfirming(true) : submit())}
          className="tactile-btn tactile-btn-primary min-h-[48px] px-6 rounded-2xl font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
        >
          <Send className="w-4 h-4" /> {sending ? "بنصحح..." : "سلّم الامتحان"}
        </button>
      </div>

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

export default function ExamPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [exam, setExam] = useState<ExamPayload | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    fetch(`/api/learn/exam/${id}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("x"))))
      .then((j) => setExam(j.exam))
      .catch(() => setMissing(true));
  }, [id]);

  return (
    <AppShell>
      {missing ? (
        <div className="tactile-card rounded-3xl p-8 text-center space-y-3">
          <div className="font-extrabold text-[#1F242B]">الامتحان ده مش موجود</div>
          <Link href="/exam" className="tactile-btn tactile-btn-primary inline-flex px-5 py-2.5 rounded-xl text-sm font-bold">امتحان جديد</Link>
        </div>
      ) : !exam ? (
        <div className="h-64 rounded-3xl bg-[#F2EADB] animate-pulse" />
      ) : exam.status === "done" ? (
        <Report exam={exam} />
      ) : (
        <Runner exam={exam} onDone={setExam} />
      )}
    </AppShell>
  );
}
