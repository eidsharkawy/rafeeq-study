"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowRight, Printer, Backpack, BookX, CalendarDays, FlaskConical, Flame, Gamepad2, Sparkles, Target } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AppProvider";
import type { WeeklyReport } from "@/lib/reports";

const MODE_NAMES: Record<string, string> = {
  flashcards: "بطاقات النطق",
  "vocab-mcq": "اختيار من متعدد",
  "listen-pick": "اسمع واختار",
  "match-pairs": "توصيل الكلمات",
  "spell-builder": "رتّب الحروف",
  "subject-quiz": "اختبار درس",
  "concept-cards": "بطاقات المفاهيم",
  dictation: "الإملاء",
  pronounce: "انطق الكلمة",
  "parent-quiz": "اختبار ولي الأمر",
  "daily-review": "مراجعة اليوم",
};

const weekdayFmt = new Intl.DateTimeFormat("ar-EG", { weekday: "short", timeZone: "UTC" });
const dateFmt = new Intl.DateTimeFormat("ar-EG", { day: "numeric", month: "short", timeZone: "UTC" });
const fmtDay = (d: string) => weekdayFmt.format(new Date(`${d}T12:00:00Z`));
const fmtDate = (d: string) => dateFmt.format(new Date(`${d}T12:00:00Z`));

function Delta({ now, before, suffix = "" }: { now: number | null; before: number | null; suffix?: string }) {
  if (now === null || before === null) return <span className="text-xs text-[#5C6370]">—</span>;
  const diff = now - before;
  if (diff === 0) return <span className="text-xs font-bold text-[#5C6370]">زي الأسبوع اللي فات</span>;
  const up = diff > 0;
  return (
    <span className={`text-xs font-extrabold ${up ? "text-[#146B5E]" : "text-[#C93B3B]"}`}>
      {up ? "▲" : "▼"} {Math.abs(diff)}
      {suffix} عن الأسبوع اللي فات
    </span>
  );
}

function Metric({ label, now, before, unit = "", suffix = "" }: { label: string; now: number | null; before: number | null; unit?: string; suffix?: string }) {
  return (
    <div className="report-box p-4 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] space-y-1">
      <div className="text-xs font-bold text-[#5C6370]">{label}</div>
      <div className="text-2xl font-extrabold text-[#1F242B]">
        {now === null ? "—" : `${now}${unit}`}
      </div>
      <div className="text-[11px] text-[#5C6370]">
        السابق: {before === null ? "—" : `${before}${unit}`}
      </div>
      <Delta now={now} before={before} suffix={suffix} />
    </div>
  );
}

function ReportInner() {
  const searchParams = useSearchParams();
  const { activeChild, authenticated } = useApp();
  const childId = searchParams.get("childId") || activeChild?.id || "";
  const [data, setData] = useState<{ child: { name: string; avatar: string; grade_level: string } | null; report: WeeklyReport } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!childId) return;
    setError("");
    fetch(`/api/reports/weekly?childId=${encodeURIComponent(childId)}`, { cache: "no-store" })
      .then(async (r) => {
        const json = await r.json();
        if (!r.ok) throw new Error(json.error || "تعذر تحميل التقرير");
        return json;
      })
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : "تعذر تحميل التقرير"));
  }, [childId]);

  if (!authenticated) {
    return (
      <div className="max-w-xl mx-auto tactile-card rounded-3xl p-8 text-center space-y-4">
        <div className="font-bold text-lg text-[#1F242B]">التقرير الأسبوعي لولي الأمر فقط</div>
        <Link href="/parent" className="tactile-btn tactile-btn-primary px-5 py-2.5 rounded-xl text-sm font-bold inline-block">
          دخول ولي الأمر
        </Link>
      </div>
    );
  }
  if (error) {
    return <div className="max-w-xl mx-auto tactile-card rounded-3xl p-8 text-center font-bold text-[#C93B3B]">{error}</div>;
  }
  if (!data) return <div className="h-64 rounded-3xl bg-[#F2EADB] animate-pulse" />;

  const { report, child } = data;
  const c = report.current;
  const p = report.previous;
  const maxMinutes = Math.max(5, ...report.daily.map((d) => d.minutes));

  return (
    <div className="report-root space-y-5">
      <div className="no-print flex items-center justify-between gap-3">
        <Link
          href="/parent"
          className="tactile-btn tactile-btn-soft px-3.5 py-2 rounded-xl text-sm font-bold inline-flex items-center gap-1.5"
        >
          <ArrowRight className="w-4 h-4" />
          <span>لوحة ولي الأمر</span>
        </Link>
        <button
          type="button"
          onClick={() => window.print()}
          className="tactile-btn tactile-btn-primary px-4 py-2 rounded-xl text-sm font-bold inline-flex items-center gap-1.5"
        >
          <Printer className="w-4 h-4" />
          <span>طباعة / حفظ PDF</span>
        </button>
      </div>

      <section className="report-box tactile-card rounded-3xl p-6 space-y-1">
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1F242B]">
          التقرير الأسبوعي {child ? `— ${child.avatar || ""} ${child.name}` : ""}
        </h1>
        <p className="text-sm text-[#5C6370]">
          من {fmtDate(c.from)} إلى {fmtDate(c.to)} • مقارنة بالأسبوع السابق ({fmtDate(p.from)} – {fmtDate(p.to)})
        </p>
      </section>

      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Metric label="وقت المذاكرة" now={c.studyMinutes} before={p.studyMinutes} unit=" د" suffix=" د" />
        <Metric label="أيام نشاط" now={c.activeDays} before={p.activeDays} unit="/7" />
        <Metric label="كلمات اتعلمها (وصلت لمستوى الإتقان)" now={c.wordsLearned} before={p.wordsLearned} />
        <Metric label="كلمات اتراجعت" now={c.wordsPracticed} before={p.wordsPracticed} />
        <Metric label="دقة التدريبات" now={c.quizAccuracy} before={p.quizAccuracy} unit="%" suffix="%" />
        <Metric label="دقة إجابات الكلمات" now={c.wordAccuracy} before={p.wordAccuracy} unit="%" suffix="%" />
        <Metric label="عدد التدريبات" now={c.sessions} before={p.sessions} />
        <Metric label="نقاط XP" now={c.xp} before={p.xp} />
      </section>

      <section className="report-box tactile-card rounded-3xl p-5 grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div>
          <div className="text-xs font-bold text-[#5C6370]">سلسلة المذاكرة الحالية</div>
          <div className="text-2xl font-extrabold text-[#C44A20] flex items-center gap-2"><Flame className="w-6 h-6" aria-hidden="true" /> {report.streak} يوم</div>
          <div className="text-xs text-[#5C6370]">أفضل سلسلة: {report.bestStreak} يوم</div>
        </div>
        <div>
          <div className="text-xs font-bold text-[#5C6370]">أيام تحقيق الهدف اليومي</div>
          <div className="text-2xl font-extrabold text-[#146B5E] flex items-center gap-2"><Target className="w-6 h-6" aria-hidden="true" /> {report.goalDays}/7</div>
        </div>
        <div>
          <div className="text-xs font-bold text-[#5C6370]">أوسمة جديدة هذا الأسبوع</div>
          <div className="text-sm font-bold text-[#9A6B16] mt-1">
            {report.newBadges.length ? report.newBadges.map((b) => `${b.emoji} ${b.title}`).join(" • ") : "—"}
          </div>
        </div>
      </section>

      {report.kg && (
        <section className="report-box tactile-card rounded-3xl p-5 space-y-2">
          <h2 className="text-base font-extrabold text-[#1F242B] flex items-center gap-2">
            <Backpack className="w-5 h-5 text-[#C44A20]" aria-hidden="true" />
            عالم رياض الأطفال — {report.kg.libraryId === "lib:kg1" ? "KG1" : "KG2"}
          </h2>
          <div className="flex flex-wrap gap-3 text-sm font-bold text-[#1F242B]">
            <span className="px-3 py-1.5 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8]">أنشطة الأسبوع: {report.kg.activitiesThisWeek}</span>
            <span className="px-3 py-1.5 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8]">نجوم الأسبوع: {report.kg.starsThisWeek}</span>
            <span className="px-3 py-1.5 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8]">وحدات مكتملة: {report.kg.unitsCompletedTotal}/{report.kg.totalUnits}</span>
          </div>
        </section>
      )}

      {report.scienceLab && (
        <section className="report-box tactile-card rounded-3xl p-5 space-y-2">
          <h2 className="text-base font-extrabold text-[#1F242B] flex items-center gap-2"><FlaskConical className="w-5 h-5 text-[#146B5E]" aria-hidden="true" /> مختبر العلوم</h2>
          <div className="flex flex-wrap gap-3 text-sm font-bold text-[#1F242B]">
            <span className="px-3 py-1.5 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8]">تجارب الأسبوع: {report.scienceLab.labsCompletedThisWeek}</span>
            <span className="px-3 py-1.5 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8]">إجمالي التجارب: {report.scienceLab.totalLabsCompleted}</span>
            <span className="px-3 py-1.5 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8]">تحقق الأسبوع: {report.scienceLab.checksCorrect}/{report.scienceLab.checksTotal}</span>
          </div>
        </section>
      )}

      <section className="report-box tactile-card rounded-3xl p-5 space-y-3">
        <h2 className="text-base font-extrabold text-[#1F242B] flex items-center gap-2"><CalendarDays className="w-5 h-5 text-[#2457A7]" aria-hidden="true" /> المذاكرة يوم بيوم (دقائق)</h2>
        <div className="grid grid-cols-7 gap-2 items-end h-40">
          {report.daily.map((d) => (
            <div key={d.day} className="flex flex-col items-center justify-end h-full gap-1">
              <span className="text-[11px] font-bold text-[#1F242B]">{d.minutes}</span>
              <div
                className="w-full max-w-[38px] rounded-t-lg bg-[#2457A7]"
                style={{ height: `${Math.max(3, (d.minutes / maxMinutes) * 100)}%` }}
              />
              <span className="text-[11px] font-bold text-[#5C6370]">{fmtDay(d.day)}</span>
              <span className="text-[10px] text-[#5C6370]">{d.attempts} إجابة</span>
            </div>
          ))}
        </div>
      </section>

      {report.modes.length > 0 && (
        <section className="report-box tactile-card rounded-3xl p-5 space-y-3">
          <h2 className="text-base font-extrabold text-[#1F242B] flex items-center gap-2"><Gamepad2 className="w-5 h-5 text-[#7A4FB5]" aria-hidden="true" /> الأنشطة هذا الأسبوع</h2>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-[#5C6370] text-xs">
                <th className="text-right py-1.5">النشاط</th>
                <th className="text-center">مرات</th>
                <th className="text-center">الدقة</th>
                <th className="text-center">دقائق</th>
              </tr>
            </thead>
            <tbody>
              {report.modes.map((m) => (
                <tr key={m.mode} className="border-t border-[#E4D9C8]">
                  <td className="py-1.5 font-bold">{MODE_NAMES[m.mode] || m.mode}</td>
                  <td className="text-center">{m.sessions}</td>
                  <td className="text-center">{m.accuracy === null ? "—" : `${m.accuracy}%`}</td>
                  <td className="text-center">{m.minutes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="report-box tactile-card rounded-3xl p-5 space-y-2">
          <h2 className="text-base font-extrabold text-[#1F242B] flex items-center gap-2"><BookX className="w-5 h-5 text-[#C93B3B]" aria-hidden="true" /> غلط فيها هذا الأسبوع</h2>
          {report.mistakes.length === 0 ? (
            <div className="text-sm text-[#5C6370]">مفيش أخطاء مسجلة هذا الأسبوع 👏</div>
          ) : (
            <ul className="space-y-1 text-sm">
              {report.mistakes.map((w) => (
                <li key={w.word} className="flex justify-between gap-2 border-b border-[#E4D9C8]/60 py-1">
                  <span>
                    <span className="font-english font-bold" dir="ltr">{w.word}</span> — {w.meaning_ar}
                  </span>
                  <span className="text-xs font-bold text-[#C93B3B] shrink-0">
                    {w.wrong} غلط من {w.attempts}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="report-box tactile-card rounded-3xl p-5 space-y-2">
          <h2 className="text-base font-extrabold text-[#1F242B] flex items-center gap-2"><Sparkles className="w-5 h-5 text-[#C44A20]" aria-hidden="true" /> الكلمات الصعبة حالياً</h2>
          {report.weakWords.length === 0 ? (
            <div className="text-sm text-[#5C6370]">لا توجد كلمات صعبة الآن</div>
          ) : (
            <ul className="space-y-1 text-sm">
              {report.weakWords.map((w) => (
                <li key={w.word} className="flex justify-between gap-2 border-b border-[#E4D9C8]/60 py-1">
                  <span>
                    <span className="font-english font-bold" dir="ltr">{w.word}</span> — {w.meaning_ar}
                  </span>
                  <span className="text-xs text-[#5C6370] shrink-0">مستوى {w.mastery_level}/5</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <p className="text-[11px] text-[#5C6370] text-center">
        وقت المذاكرة محسوب من مدة التدريبات المكتملة. &quot;اتعلمها&quot; = كلمة وصلت لمستوى ٣ من ٥ أو أكثر خلال الأسبوع.
      </p>
    </div>
  );
}

export default function WeeklyReportPage() {
  return (
    <AppShell>
      <Suspense fallback={<div className="h-64 rounded-3xl bg-[#F2EADB] animate-pulse" />}>
        <ReportInner />
      </Suspense>
    </AppShell>
  );
}
