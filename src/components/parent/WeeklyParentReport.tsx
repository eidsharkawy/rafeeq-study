"use client";

import React, { useEffect, useState } from "react";
import { Award, CalendarCheck, CalendarDays, ClipboardCheck, ChevronLeft, ChevronRight, Clock, FlaskConical, ListChecks, Printer, Sparkles, Target, TrendingDown } from "lucide-react";
import type { ChildWeeklyReport } from "@/lib/weekly-parent-report";
import { useApp } from "../AppProvider";
import { VoiceReportPlayer } from "./VoiceReportPlayer";

function accColor(a: number | null): string {
  if (a === null) return "#5C6370";
  return a >= 85 ? "#146B5E" : a >= 70 ? "#9A6B16" : "#C93B3B";
}

function Delta({ now, before, unit }: { now: number | null; before: number | null; unit: string }) {
  if (now === null || before === null) return null;
  const d = now - before;
  if (d === 0) return <span className="text-[11px] font-bold text-[#5C6370]">مثل الأسبوع السابق</span>;
  return (
    <span className={`text-[11px] font-extrabold ${d > 0 ? "text-[#146B5E]" : "text-[#C93B3B]"}`}>
      {d > 0 ? "▲" : "▼"} {Math.abs(d)}
      {unit} عن الأسبوع السابق
    </span>
  );
}

function Box({ label, value, children }: { label: string; value: string; children?: React.ReactNode }) {
  return (
    <div className="p-4 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] space-y-1">
      <div className="text-xs font-bold text-[#5C6370]">{label}</div>
      <div className="text-2xl font-extrabold text-[#1F242B]">{value}</div>
      {children}
    </div>
  );
}

/** Weekly report (Saturday to Friday): study time, subjects, accuracy, weak units, mastered items and what to review. */
export function WeeklyParentReport() {
  const { activeChild } = useApp();
  const [week, setWeek] = useState("current");
  // Report/error are tagged with child+week: switching either derives
  // back to "loading, no error" during render instead of an effect reset.
  const reportKey = activeChild?.id ? `${activeChild.id}|${week}` : "";
  const [loaded, setLoaded] = useState<{
    key: string;
    report: ChildWeeklyReport | null;
    error: string;
  } | null>(null);
  const current = loaded && loaded.key === reportKey ? loaded : null;
  const report = current?.report ?? null;
  const error = current?.error ?? "";
  const loading = Boolean(activeChild?.id) && !current;

  useEffect(() => {
    if (!activeChild?.id) return;
    let alive = true;
    fetch(`/api/reports/weekly-subjects?childId=${encodeURIComponent(activeChild.id)}&week=${encodeURIComponent(week)}`, { cache: "no-store" })
      .then(async (r) => {
        const json = await r.json();
        if (!r.ok) throw new Error(json.error || "تعذر تحميل التقرير");
        if (alive) setLoaded({ key: reportKey, report: json.report as ChildWeeklyReport, error: "" });
      })
      .catch((e) => {
        if (alive) {
          setLoaded({
            key: reportKey,
            report: null,
            error: e instanceof Error ? e.message : "تعذر تحميل التقرير",
          });
        }
      });
    return () => {
      alive = false;
    };
  }, [activeChild?.id, week, reportKey]);

  if (!activeChild?.id) {
    return <div className="tactile-card rounded-2xl p-6 text-center font-bold text-[#5C6370]">اختر طفلًا من الأعلى لعرض تقريره الأسبوعي.</div>;
  }
  if (loading && !report) return <div className="h-64 rounded-3xl bg-[#F2EADB] animate-pulse" />;
  if (error) return <div role="alert" className="rounded-2xl bg-[#F8E9E8] border border-[#B42318]/30 p-4 font-bold text-[#B42318]">{error}</div>;
  if (!report) return null;

  const r = report;
  const maxMin = Math.max(10, ...r.daily.map((d) => d.minutes));
  const goPrev = () => setWeek(shift(r.week.from, -1));
  const goNext = () => setWeek(shift(r.week.from, 7));

  return (
    <div className="space-y-6" data-testid="weekly-parent-report" aria-busy={loading}>
      <div className="tactile-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-[#1F242B] flex items-center gap-2">
            <CalendarDays className="w-6 h-6 text-[#2457A7]" />
            <span>
              تقرير الأسبوع: {r.child.avatar} {r.child.name}
            </span>
          </h2>
          <p className="text-sm font-bold text-[#5C6370] mt-1" data-testid="weekly-range">
            {r.week.label}
            {r.week.isCurrent ? " (الأسبوع الحالي)" : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={goPrev} aria-label="الأسبوع السابق" className="tactile-btn tactile-btn-soft min-h-[44px] px-3 rounded-xl text-sm font-extrabold inline-flex items-center gap-1 cursor-pointer">
            <ChevronRight className="w-4 h-4" />
            <span>السابق</span>
          </button>
          <button type="button" onClick={goNext} disabled={r.week.isCurrent} aria-label="الأسبوع التالي" className="tactile-btn tactile-btn-soft min-h-[44px] px-3 rounded-xl text-sm font-extrabold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40">
            <span>التالي</span>
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button type="button" onClick={() => window.print()} className="tactile-btn tactile-btn-soft min-h-[44px] px-3 rounded-xl text-sm font-extrabold inline-flex items-center gap-1 cursor-pointer">
            <Printer className="w-4 h-4" />
            <span>طباعة</span>
          </button>
        </div>
      </div>

      {/* key remounts per child/week so audio never mismatches the report */}
      <VoiceReportPlayer key={`${r.child.id}:${week}`} childId={r.child.id} week={week} />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Box label="وقت المذاكرة" value={`${r.totals.minutes} دقيقة`}>
          <Delta now={r.totals.minutes} before={r.totals.previousMinutes} unit=" د" />
        </Box>
        <Box label="عدد الجلسات" value={String(r.totals.sessions)}>
          <Delta now={r.totals.sessions} before={r.totals.previousSessions} unit="" />
        </Box>
        <Box label="أيام المذاكرة" value={`${r.totals.activeDays} من ٧`} />
        <Box label="دقة الإجابات" value={r.totals.accuracy === null ? "—" : `${r.totals.accuracy}٪`}>
          <Delta now={r.totals.accuracy} before={r.totals.previousAccuracy} unit="٪" />
        </Box>
      </div>

      <section className="tactile-card rounded-2xl p-4 space-y-3">
        <h3 className="font-extrabold text-[#1F242B] flex items-center gap-2">
          <Clock className="w-5 h-5 text-[#2457A7]" />
          <span>دقائق المذاكرة كل يوم</span>
        </h3>
        <div className="grid grid-cols-7 gap-2 items-end h-36" role="img" aria-label="دقائق المذاكرة اليومية">
          {r.daily.map((d) => (
            <div key={d.day} className="flex flex-col items-center justify-end h-full gap-1">
              <span className="text-[11px] font-extrabold text-[#1F242B]">{d.future ? "" : d.minutes}</span>
              <div
                className="w-full rounded-t-lg"
                style={{ height: `${Math.max(d.minutes > 0 ? 6 : 2, (d.minutes / maxMin) * 100)}%`, background: d.future ? "#E4D9C8" : d.minutes > 0 ? "#2457A7" : "#D8CDBA", opacity: d.future ? 0.5 : 1 }}
              />
              <span className="text-[11px] font-bold text-[#5C6370]">{d.weekday}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="tactile-card rounded-2xl p-4 space-y-3" data-testid="weekly-subjects">
        <h3 className="font-extrabold text-[#1F242B] flex items-center gap-2">
          <Target className="w-5 h-5 text-[#2457A7]" />
          <span>المواد التي ذاكرها ودقة كل مادة</span>
        </h3>
        {r.subjects.length === 0 ? (
          <p className="text-sm font-bold text-[#5C6370]">لا توجد مذاكرة مسجلة في هذا الأسبوع.</p>
        ) : (
          <ul className="space-y-3">
            {r.subjects.map((s) => (
              <li key={s.key} className="space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-extrabold text-[#1F242B]">{s.name}</span>
                  <span className="text-xs font-bold text-[#5C6370]">
                    {s.minutes} دقيقة • {s.sessions} جلسة • {s.activeDays} أيام
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <div className="flex-1 h-3 rounded-full bg-[#E4D9C8] overflow-hidden" role="progressbar" aria-valuenow={s.accuracy ?? 0} aria-valuemin={0} aria-valuemax={100} aria-label={`دقة ${s.name}`}>
                    <div className="h-full rounded-full" style={{ width: `${s.accuracy ?? 0}%`, background: accColor(s.accuracy) }} />
                  </div>
                  <span className="text-sm font-extrabold w-14 text-left" style={{ color: accColor(s.accuracy) }}>
                    {s.accuracy === null ? "—" : `${s.accuracy}٪`}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {r.kg && (
        <section className="tactile-card rounded-2xl p-4 space-y-3" data-testid="weekly-kg">
          <h3 className="font-extrabold text-[#1F242B] flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-[#E6A817]" />
            <span>عالم رياض الأطفال — {r.kg.libraryId === "lib:kg1" ? "KG1" : "KG2"}</span>
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
            <div className="rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] p-2"><p className="text-lg font-extrabold text-[#2457A7]">{r.kg.activitiesThisWeek}</p><p className="text-[11px] font-bold text-[#5C6370]">أنشطة هذا الأسبوع</p></div>
            <div className="rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] p-2"><p className="text-lg font-extrabold text-[#B87D00]">{r.kg.starsThisWeek}</p><p className="text-[11px] font-bold text-[#5C6370]">نجوم الأسبوع</p></div>
            <div className="rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] p-2"><p dir="ltr" className="text-lg font-extrabold text-[#146B5E]">{r.kg.unitsCompletedTotal} / {r.kg.totalUnits}</p><p className="text-[11px] font-bold text-[#5C6370]">وحدات مكتملة</p></div>
            <div className="rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] p-2"><p dir="ltr" className="text-lg font-extrabold text-[#1F242B]">{r.kg.totalStars} / {r.kg.maxStars}</p><p className="text-[11px] font-bold text-[#5C6370]">إجمالي النجوم</p></div>
          </div>
        </section>
      )}

      {r.scienceLab && (
        <section className="tactile-card rounded-2xl p-4 space-y-3" data-testid="weekly-science-lab">
          <h3 className="font-extrabold text-[#1F242B] flex items-center gap-2">
            <FlaskConical className="w-5 h-5 text-[#146B5E]" />
            <span>مختبر العلوم</span>
          </h3>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] p-2"><p className="text-lg font-extrabold text-[#146B5E]">{r.scienceLab.labsCompletedThisWeek}</p><p className="text-[11px] font-bold text-[#5C6370]">تجارب هذا الأسبوع</p></div>
            <div className="rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] p-2"><p className="text-lg font-extrabold text-[#2457A7]">{r.scienceLab.totalLabsCompleted}</p><p className="text-[11px] font-bold text-[#5C6370]">إجمالي المكتملة</p></div>
            <div className="rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] p-2"><p dir="ltr" className="text-lg font-extrabold text-[#B87D00]">{r.scienceLab.checksCorrect} / {r.scienceLab.checksTotal}</p><p className="text-[11px] font-bold text-[#5C6370]">تحقق الأسبوع</p></div>
          </div>
          {r.scienceLab.titlesThisWeek.length > 0 && (
            <p className="text-xs font-bold text-[#5C6370]">التجارب المنجزة: {r.scienceLab.titlesThisWeek.join(" • ")}</p>
          )}
        </section>
      )}

      {r.studyPlan && (r.studyPlan.planned > 0 || r.studyPlan.overdueNow > 0) && (
        <section className="tactile-card rounded-2xl p-4 space-y-3" data-testid="weekly-study-plan">
          <h3 className="font-extrabold text-[#1F242B] flex items-center gap-2">
            <CalendarCheck className="w-5 h-5 text-[#146B5E]" />
            <span>جدول المذاكرة هذا الأسبوع</span>
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
            <div className="rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] p-2"><p dir="ltr" className="text-lg font-extrabold" style={{ color: accColor(r.studyPlan.pct ?? 0) }}>{r.studyPlan.done} / {r.studyPlan.planned}</p><p className="text-[11px] font-bold text-[#5C6370]">دروس أُنجزت</p></div>
            <div className="rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] p-2"><p dir="ltr" className="text-lg font-extrabold text-[#1F242B]">{r.studyPlan.daysCompleted} / {r.studyPlan.daysPlanned}</p><p className="text-[11px] font-bold text-[#5C6370]">أيام اكتملت</p></div>
            <div className="rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] p-2"><p className="text-lg font-extrabold text-[#C44A20]">{r.studyPlan.streak}</p><p className="text-[11px] font-bold text-[#5C6370]">سلسلة أيام كاملة</p></div>
            <div className="rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] p-2"><p className="text-lg font-extrabold" style={{ color: r.studyPlan.overdueNow ? "#C44A20" : "#146B5E" }}>{r.studyPlan.overdueNow}</p><p className="text-[11px] font-bold text-[#5C6370]">متأخرة الآن</p></div>
          </div>
        </section>
      )}

      {r.parentQuizzes && r.parentQuizzes.length > 0 && (
        <section className="tactile-card rounded-2xl p-4 space-y-3" data-testid="weekly-parent-quizzes">
          <h3 className="font-extrabold text-[#1F242B] flex items-center gap-2">
            <ClipboardCheck className="w-5 h-5 text-[#7A4FB5]" />
            <span>اختبارات ولي الأمر هذا الأسبوع</span>
          </h3>
          <ul className="space-y-2">
            {r.parentQuizzes.map((q, i) => (
              <li key={i} className="flex items-center justify-between gap-3 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] px-3 py-2">
                <span className="min-w-0">
                  <span className="block font-extrabold text-[#1F242B] truncate">{q.title}</span>
                  <span className="block text-xs text-[#5C6370]">
                    {q.subject} • {q.score} من {q.total}
                    {q.late ? " • سُلّم متأخرًا" : ""}
                  </span>
                </span>
                <span className="text-lg font-extrabold" style={{ color: accColor(q.pct) }}>
                  {q.pct}٪
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="tactile-card rounded-2xl p-4 space-y-3" data-testid="weekly-weak">
          <h3 className="font-extrabold text-[#1F242B] flex items-center gap-2">
            <TrendingDown className="w-5 h-5 text-[#C93B3B]" />
            <span>أضعف الوحدات</span>
          </h3>
          {r.weakestUnits.length === 0 ? (
            <p className="text-sm font-bold text-[#5C6370]">لا توجد وحدات كفاية للمقارنة هذا الأسبوع.</p>
          ) : (
            <ul className="space-y-2">
              {r.weakestUnits.map((u) => (
                <li key={u.folderId} className="flex items-center justify-between gap-3 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] px-3 py-2">
                  <span className="min-w-0">
                    <span className="block font-extrabold text-[#1F242B] truncate">{u.unit}</span>
                    <span className="block text-xs text-[#5C6370]">
                      {u.subject} • {u.sessions} جلسة • {u.questions} سؤال
                    </span>
                  </span>
                  <span className="text-lg font-extrabold" style={{ color: accColor(u.accuracy) }}>
                    {u.accuracy}٪
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="tactile-card rounded-2xl p-4 space-y-3" data-testid="weekly-mastered">
          <h3 className="font-extrabold text-[#1F242B] flex items-center gap-2">
            <Award className="w-5 h-5 text-[#146B5E]" />
            <span>ما أتقنه هذا الأسبوع</span>
          </h3>
          <div className="flex flex-wrap gap-2 text-sm font-extrabold">
            <span className="px-3 py-1.5 rounded-xl bg-[#146B5E]/12 text-[#146B5E]">{r.mastered.words} كلمة</span>
            <span className="px-3 py-1.5 rounded-xl bg-[#146B5E]/12 text-[#146B5E]">{r.mastered.cards} بطاقة</span>
            {r.mastered.timesTables.map((t) => (
              <span key={t} className="px-3 py-1.5 rounded-xl bg-[#E6A817]/20 text-[#9A6B16]">
                جدول {t}
              </span>
            ))}
          </div>
          {r.mastered.bySubject.length > 0 && (
            <ul className="text-sm text-[#1F242B] space-y-1">
              {r.mastered.bySubject.map((m) => (
                <li key={m.subject} className="flex justify-between gap-3">
                  <span className="font-bold">{m.subject}</span>
                  <span className="text-[#5C6370]">
                    {m.words} كلمة • {m.cards} بطاقة
                  </span>
                </li>
              ))}
            </ul>
          )}
          {r.mastered.wordSamples.length > 0 && (
            <p className="text-xs text-[#5C6370]" dir="auto">
              أمثلة: {r.mastered.wordSamples.map((w) => w.word).join("، ")}
            </p>
          )}
        </section>
      </div>

      <section className="tactile-card rounded-2xl p-4 space-y-3" data-testid="weekly-review">
        <h3 className="font-extrabold text-[#1F242B] flex items-center gap-2">
          <ListChecks className="w-5 h-5 text-[#2457A7]" />
          <span>المراجعة المقترحة</span>
        </h3>
        {r.recommendedReview.length === 0 ? (
          <p className="text-sm font-bold text-[#146B5E]">لا توجد نقاط ضعف تحتاج مراجعة الآن. أحسنت!</p>
        ) : (
          <ul className="space-y-2 list-disc pr-5 text-sm font-bold text-[#1F242B]">
            {r.recommendedReview.map((it, i) => (
              <li key={i}>{it.text}</li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

/** A day inside the wanted week: `from` shifted by n days (the API snaps it to its Saturday). */
function shift(day: string, n: number): string {
  const ms = Date.parse(`${day}T12:00:00+03:00`) + n * 24 * 60 * 60 * 1000;
  return new Date(ms + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}
