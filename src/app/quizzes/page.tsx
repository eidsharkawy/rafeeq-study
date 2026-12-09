"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ClipboardCheck, Clock, CheckCircle2, Hourglass, RotateCcw } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AppProvider";
import { quizDue, type ChildQuizItem, type ChildQuizzes } from "@/components/ParentQuizzesCard";

const tone = (p: number) => (p >= 85 ? "#146B5E" : p >= 60 ? "#9A6B16" : "#C93B3B");

function Row({ q }: { q: ChildQuizItem }) {
  const done = q.status === "done";
  return (
    <Link href={`/quizzes/${q.assignment_id}`} className="flex items-center justify-between gap-3 p-4 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] hover:border-[#7A4FB5]" data-testid="quiz-row">
      <div className="min-w-0 space-y-1">
        <div className="font-extrabold text-[#1F242B] truncate">{q.title}</div>
        <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-[#5C6370]">
          <span>{q.subject_name}</span>
          <span>• {q.total} سؤال</span>
          {q.time_limit_sec ? <span className="inline-flex items-center gap-1"><Clock className="w-3 h-3" />{Math.round(q.time_limit_sec / 60)} دقيقة</span> : null}
          {!done && q.due_at && <span className={q.overdue ? "text-[#C93B3B]" : ""}>• {q.overdue ? "فات الموعد" : `لحد ${quizDue(q.due_at)}`}</span>}
          {done && q.late && <span className="text-[#C93B3B]">• اتسلّم متأخر</span>}
          {done && (q.attempts_count || 0) > 1 && <span className="text-[#7A4FB5]">• {q.attempts_count} محاولات</span>}
        </div>
      </div>
      {done ? (
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-lg font-extrabold" style={{ color: tone(q.pct) }}>{q.score}/{q.total} ({q.pct}%)</span>
          <span className="px-2.5 py-1 rounded-xl bg-[#7A4FB5]/10 text-[#7A4FB5] text-xs font-extrabold inline-flex items-center gap-1"><RotateCcw className="w-3.5 h-3.5" aria-hidden="true" /> مراجعة / إعادة</span>
        </div>
      ) : (
        <span className="tactile-btn tactile-btn-primary px-4 py-2 rounded-xl text-sm font-bold inline-flex items-center gap-1 shrink-0">
          {q.status === "started" ? "كمّل" : "ابدأ"} <ChevronLeft className="w-4 h-4" />
        </span>
      )}
    </Link>
  );
}

export default function QuizzesPage() {
  const { activeChild } = useApp();
  const [data, setData] = useState<ChildQuizzes | null>(null);
  useEffect(() => {
    fetch("/api/quizzes/mine", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { pending: [], done: [], pendingCount: 0 }))
      .then(setData)
      .catch(() => setData({ pending: [], done: [], pendingCount: 0 }));
  }, [activeChild?.id]);

  return (
    <AppShell>
      <section className="tactile-card rounded-3xl p-5 sm:p-7 mb-5 space-y-1">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#7A4FB5]/10 text-[#7A4FB5] text-xs font-bold">
          <ClipboardCheck className="w-3.5 h-3.5" />
          <span>اختبارات من ولي الأمر</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1F242B]">اختباراتك</h1>
        <p className="text-sm text-[#5C6370]">الاختبارات اللي بعتها لك ولي أمرك. خلّصها قبل الموعد، ونتيجتك هتوصله.</p>
      </section>
      {data === null ? (
        <div className="h-48 rounded-3xl bg-[#F2EADB] animate-pulse" />
      ) : (
        <div className="space-y-5">
          <section className="tactile-card rounded-3xl p-5 space-y-3">
            <h2 className="font-extrabold text-[#1F242B] flex items-center gap-2"><Hourglass className="w-5 h-5 text-[#7A4FB5]" aria-hidden="true" /> مستنياك ({data.pending.length})</h2>
            {data.pending.length === 0 ? <p className="text-sm font-bold text-[#5C6370]">مفيش اختبارات مستنياك دلوقتي 🎉</p> : data.pending.map((q) => <Row key={q.assignment_id} q={q} />)}
          </section>
          {data.done.length > 0 && (
            <section className="tactile-card rounded-3xl p-5 space-y-3">
              <h2 className="font-extrabold text-[#1F242B] flex items-center gap-2"><CheckCircle2 className="w-5 h-5 text-[#146B5E]" aria-hidden="true" /> اللي خلّصتها</h2>
              {data.done.map((q) => <Row key={q.assignment_id} q={q} />)}
            </section>
          )}
        </div>
      )}
    </AppShell>
  );
}
