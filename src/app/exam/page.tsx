"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckSquare, ChevronLeft, ClipboardList, Clock, History, Square, BookOpen, CalendarDays, Check, HelpCircle, Layers, Timer } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AppProvider";
import type { ExamSubjectOption } from "@/lib/learning";
import { RafiqFace } from "@/components/learn/RafiqFace";
import { MOCK_EXAM_SECONDS_OPTIONS, mockExamGrade, type MockExamDefaults } from "@/lib/mock-exam-core";

interface HistoryRow {
  id: string;
  title: string;
  status: string;
  score: number;
  total: number;
  pct: number;
  started_at: string;
}

const COUNTS = [10, 20, 30];

export default function ExamSetupPage() {
  const { activeChild } = useApp();
  const router = useRouter();
  const [subjects, setSubjects] = useState<ExamSubjectOption[] | null>(null);
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [subjectId, setSubjectId] = useState("");
  const [unitIds, setUnitIds] = useState<string[]>([]);
  const [count, setCount] = useState(10);
  const [secondsPerQuestion, setSecondsPerQuestion] = useState(60);
  const [defaults, setDefaults] = useState<(MockExamDefaults & { gradeLevel: string }) | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/learn/exam", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { subjects: [], history: [] }))
      .then((j) => {
        setSubjects(j.subjects || []);
        setHistory(j.history || []);
        if (j.defaults) {
          setDefaults(j.defaults);
          setCount(j.defaults.count);
          setSecondsPerQuestion(j.defaults.secondsPerQuestion);
        }
        if (j.subjects?.[0]) setSubjectId(j.subjects[0].id);
      })
      .catch(() => setSubjects([]));
  }, [activeChild?.id]);

  const subject = useMemo(() => subjects?.find((s) => s.id === subjectId) || null, [subjects, subjectId]);
  const available = subject
    ? unitIds.length
      ? subject.units.filter((u) => unitIds.includes(u.id)).reduce((s, u) => s + u.questions, 0)
      : subject.questions
    : 0;
  const finalCount = Math.min(count, available);

  const toggleUnit = (id: string) => setUnitIds((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));

  const start = async () => {
    if (!subject) return;
    setBusy(true);
    setError("");
    const res = await fetch("/api/learn/exam", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ subject_id: subject.id, unit_ids: unitIds, count, seconds_per_question: secondsPerQuestion }),
    }).catch(() => null);
    const j = res ? await res.json().catch(() => ({})) : {};
    if (!res || !res.ok) {
      setError(j.error || "معرفناش نجهز الامتحان، جرّب تاني");
      setBusy(false);
      return;
    }
    router.push(`/exam/${j.id}`);
  };

  return (
    <AppShell>
      <section className="tactile-card rounded-3xl p-5 sm:p-7 mb-5 flex items-start gap-4">
        <RafiqFace mood="thinking" feedback={false} className="w-16 shrink-0 sm:w-20" />
        <div className="space-y-1 min-w-0">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#7A4FB5]/10 text-[#7A4FB5] text-xs font-bold">
          <ClipboardList className="w-3.5 h-3.5" />
          <span>امتحان تجريبي</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1F242B]">امتحن نفسك قبل الامتحان</h1>
        <p className="text-sm text-[#5C6370]">اختار المادة والوحدات وعدد الأسئلة والوقت. المؤقّت بيعدّ وبيسلّم لوحده لما الوقت يخلص، وفي الآخر هتعرف درجتك وتراجع كل سؤال.</p>
        {defaults?.gradeLevel && (
          <p className="text-xs font-bold text-[#7A4FB5]">
            {activeChild?.name ? `${activeChild.name} — ` : ""}{defaults.gradeLevel}: الافتراضي {defaults.count} سؤال، {defaults.secondsPerQuestion} ثانية لكل سؤال
          </p>
        )}
        </div>
      </section>

      {subjects === null ? (
        <div className="h-64 rounded-3xl bg-[#F2EADB] animate-pulse" />
      ) : subjects.length === 0 ? (
        <div className="tactile-card rounded-3xl p-8 text-center text-sm font-bold text-[#5C6370]">لسه مفيش أسئلة كفاية في موادك علشان نعمل امتحان.</div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 space-y-5">
            <section className="tactile-card rounded-3xl p-5 space-y-3">
              <h2 className="font-extrabold text-[#1F242B] flex items-center gap-2"><BookOpen className="w-5 h-5 text-[#7A4FB5]" aria-hidden="true" /> ١. اختار المادة</h2>
              <div className="flex flex-wrap gap-2">
                {subjects.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => { setSubjectId(s.id); setUnitIds([]); }}
                    className={`min-h-[44px] px-4 py-2 rounded-2xl border-2 text-sm font-bold cursor-pointer ${
                      s.id === subjectId ? "border-[#7A4FB5] bg-[#7A4FB5]/10 text-[#7A4FB5]" : "border-[#E4D9C8] bg-[#FFFDF9] text-[#1F242B]"
                    }`}
                  >
                    {s.name} <span className="text-xs opacity-70">({s.questions})</span>
                  </button>
                ))}
              </div>
            </section>

            {subject && subject.units.length > 0 && (
              <section className="tactile-card rounded-3xl p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-extrabold text-[#1F242B] flex items-center gap-2"><Layers className="w-5 h-5 text-[#7A4FB5]" aria-hidden="true" /> ٢. اختار الوحدات</h2>
                  <button type="button" onClick={() => setUnitIds([])} className="text-xs font-bold text-[#2457A7] cursor-pointer inline-flex items-center gap-1 min-h-[36px]">
                    {!unitIds.length && <Check className="w-3.5 h-3.5" aria-hidden="true" />} كل الوحدات
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {subject.units.map((u) => {
                    const on = unitIds.includes(u.id);
                    return (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => toggleUnit(u.id)}
                        className={`min-h-[48px] px-3 py-2 rounded-2xl border text-right text-sm font-bold flex items-center gap-2 cursor-pointer ${
                          on ? "border-[#7A4FB5] bg-[#7A4FB5]/8 text-[#1F242B]" : "border-[#E4D9C8] bg-[#FAF6EE] text-[#1F242B]"
                        }`}
                      >
                        {on ? <CheckSquare className="w-4 h-4 text-[#7A4FB5] shrink-0" /> : <Square className="w-4 h-4 text-[#8B8172] shrink-0" />}
                        <span className="flex-1 min-w-0 leading-snug">{u.name}</span>
                        <span className="text-xs text-[#5C6370]">{u.questions}</span>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            <section className="tactile-card rounded-3xl p-5 space-y-3">
              <h2 className="font-extrabold text-[#1F242B] flex items-center gap-2"><HelpCircle className="w-5 h-5 text-[#7A4FB5]" aria-hidden="true" /> ٣. عدد الأسئلة</h2>
              <div className="flex flex-wrap gap-2">
                {COUNTS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    disabled={available < 5}
                    onClick={() => setCount(c)}
                    className={`min-h-[44px] px-5 rounded-2xl border-2 text-sm font-bold cursor-pointer ${
                      c === count ? "border-[#7A4FB5] bg-[#7A4FB5]/10 text-[#7A4FB5]" : "border-[#E4D9C8] bg-[#FFFDF9] text-[#1F242B]"
                    }`}
                  >
                    {c} سؤال
                  </button>
                ))}
              </div>
              <h2 className="font-extrabold text-[#1F242B] pt-1 flex items-center gap-2"><Timer className="w-5 h-5 text-[#7A4FB5]" aria-hidden="true" /> ٤. الوقت لكل سؤال</h2>
              <div className="flex flex-wrap gap-2">
                {MOCK_EXAM_SECONDS_OPTIONS.map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => setSecondsPerQuestion(sec)}
                    className={`min-h-[44px] px-5 rounded-2xl border-2 text-sm font-bold cursor-pointer ${
                      sec === secondsPerQuestion ? "border-[#7A4FB5] bg-[#7A4FB5]/10 text-[#7A4FB5]" : "border-[#E4D9C8] bg-[#FFFDF9] text-[#1F242B]"
                    }`}
                  >
                    {sec} ثانية
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <div className="text-sm font-bold text-[#5C6370] inline-flex items-center gap-1.5">
                  <Clock className="w-4 h-4" />
                  {finalCount} سؤال في {Math.round((finalCount * secondsPerQuestion) / 60)} دقيقة
                </div>
                <button
                  type="button"
                  onClick={start}
                  disabled={busy || finalCount < 5}
                  data-testid="start-exam"
                  className="tactile-btn tactile-btn-primary min-h-[48px] px-6 rounded-2xl font-bold inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer"
                >
                  {busy ? "بنجهز الامتحان..." : "ابدأ الامتحان"}
                  <ChevronLeft className="w-4 h-4" />
                </button>
              </div>
              {error && <p className="text-sm font-bold text-[#C93B3B]">{error}</p>}
            </section>
          </div>

          <aside className="tactile-card rounded-3xl p-5 space-y-3 h-fit">
            <h2 className="font-extrabold text-[#1F242B] flex items-center gap-2">
              <History className="w-4 h-4 text-[#7A4FB5]" /> امتحاناتك اللي فاتت
            </h2>
            <Link href="/exam-plan" className="flex items-center gap-2 p-3 rounded-2xl bg-[#7A4FB5]/8 border border-[#7A4FB5]/25 text-sm font-extrabold text-[#7A4FB5]">
              <CalendarDays className="w-5 h-5 shrink-0" aria-hidden="true" />
              <span className="flex-1">عندك امتحان بتاريخ معين؟ اعمل خطة مذاكرة ذكية لحد يومه</span>
              <ChevronLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
            </Link>
            {history.length === 0 ? (
              <p className="text-sm text-[#5C6370]">لسه ما امتحنتش. أول امتحان هيظهر هنا.</p>
            ) : (
              <div className="space-y-2">
                {history.map((h) => (
                  <Link key={h.id} href={`/exam/${h.id}`} className="block p-3 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] hover:border-[#7A4FB5]">
                    <div className="text-sm font-bold text-[#1F242B] truncate">{h.title}</div>
                    <div className="flex items-center justify-between text-xs font-bold mt-1">
                      <span className="text-[#5C6370]">{new Date(h.started_at).toLocaleDateString("ar-EG", { day: "numeric", month: "short" })}</span>
                      {h.status === "done" ? (
                        <span className={h.pct >= 85 ? "text-[#146B5E]" : h.pct >= 60 ? "text-[#9A6B16]" : "text-[#C93B3B]"}>
                          {h.score}/{h.total} ({h.pct}%) • {mockExamGrade(h.pct).label}
                        </span>
                      ) : (
                        <span className="text-[#2457A7]">لسه ما خلصش</span>
                      )}
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </aside>
        </div>
      )}
    </AppShell>
  );
}
