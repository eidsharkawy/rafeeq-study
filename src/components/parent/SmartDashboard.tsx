"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Brain, CalendarRange, Play, Sparkles, Target, TrendingDown, Type, X, LayoutDashboard } from "lucide-react";
import type { SmartDashboard as SmartDashboardData } from "@/lib/parent-smart-dashboard";
import { useApp } from "../AppProvider";

function accColor(a: number | null): string {
  if (a === null) return "#5C6370";
  return a >= 85 ? "#146B5E" : a >= 70 ? "#9A6B16" : "#C93B3B";
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] p-2 text-center">
      <p className="text-lg font-extrabold text-[#1F242B]">{value}</p>
      <p className="text-[11px] font-bold text-[#5C6370]">{label}</p>
    </div>
  );
}

function ChildCard({ d }: { d: SmartDashboardData }) {
  const { selectChild } = useApp();
  const router = useRouter();
  const [starting, setStarting] = useState(false);
  const a = d.activity;

  const startReview = async () => {
    setStarting(true);
    await selectChild(d.child.id);
    router.push("/focus-review");
  };

  return (
    <section className="tactile-card rounded-2xl p-4 space-y-4" data-testid={`smart-dashboard-${d.child.id}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-extrabold text-[#1F242B]">
            {d.child.avatar} {d.child.name}
            {d.child.gradeLevel ? <span className="text-sm font-bold text-[#5C6370]"> — {d.child.gradeLevel}</span> : null}
          </h3>
          <p className="text-xs font-bold text-[#5C6370] flex items-center gap-1 mt-0.5">
            <CalendarRange className="w-3.5 h-3.5" />
            <span>{d.range.label}</span>
          </p>
        </div>
        <button
          type="button"
          onClick={startReview}
          disabled={starting || d.focus.total === 0}
          className="tactile-btn tactile-btn-primary min-h-[44px] px-4 rounded-xl text-sm font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
          data-testid="start-focus-review"
        >
          <Play className="w-4 h-4" />
          <span>{starting ? "بيجهّز المراجعة..." : "ابدأ مراجعة على النقاط دي"}</span>
        </button>
      </div>

      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
        <Stat label="جلسات مذاكرة" value={String(a.sessions)} />
        <Stat label="اختبارات" value={String(a.tests)} />
        <Stat label="نقاط XP" value={String(a.xp)} />
        <Stat label="أيام نشاط" value={`${a.activeDays} من ٧`} />
        <Stat label="دقائق" value={String(a.minutes)} />
        <Stat label="الدقة" value={a.accuracy === null ? "—" : `${a.accuracy}٪`} />
      </div>
      <p className="text-[11px] font-bold text-[#5C6370]">
        الاختبارات: جدول ضرب {a.timesTests} • اختبارات ولي الأمر {a.parentQuizzes} • امتحانات تجريبية {a.mockExams}
      </p>
      {d.reviewOutlook && (
        <p className="text-xs font-bold text-[#2457A7]" data-testid="review-outlook">
          المراجعة المتباعدة: مستحق النهاردة {d.reviewOutlook.dueToday} • بكرة {d.reviewOutlook.dueTomorrow} • الأسبوع
          الجاي {d.reviewOutlook.dueThisWeek} (كلمات وأسئلة وجدول ضرب)
        </p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="space-y-2">
          <h4 className="font-extrabold text-[#1F242B] flex items-center gap-1.5 text-sm">
            <TrendingDown className="w-4 h-4 text-[#C93B3B]" />
            <span>أكتر مواضيع بيغلط فيها</span>
          </h4>
          {d.weakUnits.length === 0 && d.weakSubjects.length === 0 ? (
            <p className="text-sm font-bold text-[#5C6370]">مفيش جلسات كفاية آخر ٧ أيام للحكم على المواضيع الضعيفة.</p>
          ) : (
            <ul className="space-y-1.5">
              {d.weakUnits.map((u) => (
                <li key={u.folderId} className="flex items-center justify-between gap-2 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] px-3 py-2 text-sm">
                  <span className="min-w-0">
                    <span className="block font-extrabold text-[#1F242B] truncate">{u.unit}</span>
                    <span className="block text-[11px] text-[#5C6370]">{u.subject} • {u.sessions} جلسة • {u.questions} سؤال</span>
                  </span>
                  <span className="font-extrabold" style={{ color: accColor(u.accuracy) }}>{u.accuracy}٪</span>
                </li>
              ))}
              {d.weakSubjects.map((s) => (
                <li key={s.name} className="flex items-center justify-between gap-2 px-3 py-1 text-sm">
                  <span className="font-bold text-[#5C6370]">مادة {s.name}</span>
                  <span className="font-extrabold" style={{ color: accColor(s.accuracy) }}>{s.accuracy}٪</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="space-y-2">
          <h4 className="font-extrabold text-[#1F242B] flex items-center gap-1.5 text-sm">
            <X className="w-4 h-4 text-[#C93B3B]" />
            <span>جدول الضرب الواقع فيه</span>
          </h4>
          {d.times.weakFacts.length === 0 ? (
            <p className="text-sm font-bold text-[#5C6370]">مفيش عمليات ضرب مسجلة عليها أخطاء.</p>
          ) : (
            <>
              <div className="flex flex-wrap gap-1.5">
                {d.times.weakFacts.slice(0, 10).map((f) => (
                  <span key={`${f.a}x${f.b}`} className="px-2.5 py-1 rounded-lg bg-[#C93B3B]/8 border border-[#C93B3B]/25 text-sm font-extrabold text-[#1F242B]" dir="ltr">
                    {f.a}×{f.b}={f.answer}
                    <span className="text-[10px] text-[#C93B3B]"> ✗{f.wrong}</span>
                    {f.due ? <span className="text-[10px] text-[#9A6B16]"> ⏰</span> : null}
                  </span>
                ))}
              </div>
              {d.times.weakTables.length > 0 && (
                <p className="text-xs font-bold text-[#5C6370]">
                  أضعف الجداول:{" "}
                  {d.times.weakTables.map((t) => `جدول ${t.table} (${t.accuracy ?? "—"}٪${t.mastered ? "، متقن" : ""})`).join(" • ")}
                  {d.times.dueFacts > 0 ? ` — ${d.times.dueFacts} عملية معاد مراجعتها جه` : ""}
                </p>
              )}
            </>
          )}
        </div>
      </div>

      <div className="space-y-2">
        <h4 className="font-extrabold text-[#1F242B] flex items-center gap-1.5 text-sm">
          <Type className="w-4 h-4 text-[#2457A7]" />
          <span>
            الكلمات الضعيفة واللي قرب ينساها
            {d.weakWordsTotal > 0 ? ` (${d.weakWordsTotal} كلمة، ${d.dueWords} معاد مراجعتها، ${d.forgottenWords} قربت تتنسي)` : ""}
          </span>
        </h4>
        {d.weakWords.length === 0 ? (
          <p className="text-sm font-bold text-[#146B5E]">مفيش كلمات ضعيفة مسجلة. برافو!</p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {d.weakWords.map((w) => (
              <span key={w.id} className="px-2.5 py-1.5 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] text-sm font-bold text-[#1F242B] inline-flex items-center gap-1.5">
                <span>{w.emoji}</span>
                <span className="font-english" dir="ltr">{w.word}</span>
                <span className="text-xs text-[#5C6370]">({w.meaning})</span>
                <span className="text-[10px] font-extrabold text-[#C93B3B]">✗{w.wrong}</span>
                {w.recentWrong > 0 ? <span className="text-[10px] font-bold text-[#9A6B16]">آخر أسبوع ✗{w.recentWrong}</span> : null}
                {w.forgotten ? <span className="text-[10px] font-extrabold text-[#C44A20]">قربت تتنسي</span> : w.due ? <span className="text-[10px] font-bold text-[#9A6B16]">معادها جه</span> : null}
              </span>
            ))}
          </div>
        )}
      </div>

      <p className="text-xs font-bold text-[#5C6370] flex items-center gap-1.5">
        <Target className="w-3.5 h-3.5" />
        <span>
          {d.focus.total > 0
            ? `جلسة المراجعة المركزة جاهزة: ${d.focus.total} سؤال (${d.focus.words} كلمات • ${d.focus.questions} أسئلة من المواضيع الضعيفة • ${d.focus.times} جدول ضرب). الزرار بيبدّل للطفل ده ويفتح الجلسة على طول.`
            : "مفيش نقاط ضعف كفاية لعمل جلسة مراجعة مركزة دلوقتي — خليه يحل شوية أسئلة الأول."}
        </span>
      </p>
    </section>
  );
}

/** Smart dashboard: one card per child with last-7-days activity, weak points, and a focused-review start. */
export function SmartDashboard() {
  const [dashboards, setDashboards] = useState<SmartDashboardData[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/reports/smart-dashboard", { cache: "no-store" })
      .then(async (r) => {
        const json = await r.json();
        if (!r.ok) throw new Error(json.error || "تعذر تحميل اللوحة الذكية");
        setDashboards(json.dashboards as SmartDashboardData[]);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "تعذر تحميل اللوحة الذكية"));
  }, []);

  if (error) {
    return <div role="alert" className="rounded-2xl bg-[#F8E9E8] border border-[#B42318]/30 p-4 font-bold text-[#B42318]">{error}</div>;
  }
  if (!dashboards) return <div className="h-64 rounded-3xl bg-[#F2EADB] animate-pulse" />;
  if (dashboards.length === 0) {
    return <div className="tactile-card rounded-2xl p-6 text-center font-bold text-[#5C6370]">ضيف طفل من تبويب «إدارة الأطفال» علشان تظهر لوحته الذكية هنا.</div>;
  }

  return (
    <div className="space-y-4" data-testid="smart-dashboard">
      <div className="flex items-center gap-2">
        <Brain className="w-6 h-6 text-[#2457A7]" />
        <h2 className="text-xl font-extrabold text-[#1F242B] flex items-center gap-2"><LayoutDashboard className="w-6 h-6 text-[#2457A7]" aria-hidden="true" /> اللوحة الذكية — تقرير آخر ٧ أيام لكل طفل</h2>
        <Sparkles className="w-4 h-4 text-[#E6A817]" />
      </div>
      {dashboards.map((d) => (
        <ChildCard key={d.child.id} d={d} />
      ))}
    </div>
  );
}
