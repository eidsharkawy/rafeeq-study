"use client";

import React from "react";
import Link from "next/link";
import { Award, CheckCircle2, GraduationCap, Lock, RefreshCcw, Zap, Calculator, Play, Target } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { isTimesTablesGrade } from "@/lib/grades";
import { TABLES } from "@/lib/times-content";
import { useTimesState } from "@/lib/times-client";
import { TIMES_TABLES_ART } from "@/lib/foundation";
import { FoundationArt } from "@/components/FoundationArt";

export function useTimesEligible(): boolean {
  const { activeChild } = useApp();
  return Boolean(activeChild && isTimesTablesGrade(activeChild.grade_level));
}

/** Home-page section and hub page body. Renders nothing for children who aren't primary/preparatory. */
export function TimesHub({ compact = false }: { compact?: boolean }) {
  const eligible = useTimesEligible();
  const { activeChild } = useApp();
  const { state, error, loading } = useTimesState(eligible);

  if (!eligible) return null;

  if (loading) return <div className="h-40 rounded-3xl bg-[#F2EADB] animate-pulse mb-8" />;
  if (error || !state) {
    return (
      <section className="mb-8 tactile-card rounded-3xl p-5 text-sm font-bold text-[#C93B3B]">{error || "تعذر تحميل جدول الضرب"}</section>
    );
  }

  const nextTable = state.tables.find((t) => t.unlocked && !t.mastered);
  // Parent-chosen focus: the child repeats this table (even if already
  // mastered) instead of moving on to the next one.
  const focusTable = state.focus > 0 ? state.tables.find((t) => t.n === state.focus) : null;
  const ctaTable = focusTable?.unlocked ? focusTable : nextTable;
  const canSpeed = state.masteredCount > 0;

  return (
    <section id="times-tables" className="mb-8 scroll-mt-28" data-testid="times-section">
      <div className="tactile-card rounded-3xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <FoundationArt
              art={TIMES_TABLES_ART}
              className="w-28 h-[5.25rem] object-cover rounded-2xl border border-[#E4D9C8] shrink-0 hidden sm:block"
            />
            <div>
            <h2 className="text-lg sm:text-xl font-extrabold text-[#1F242B] flex items-center gap-2">
              <span className="w-10 h-10 rounded-2xl bg-[#C44A20]/12 text-[#C44A20] flex items-center justify-center shrink-0"><Calculator className="w-5 h-5" aria-hidden="true" /></span>
              <span>جدول الضرب</span>
            </h2>
            <p className="text-xs sm:text-sm text-[#5C6370] mt-1">
              {activeChild?.name}، أتقنت {state.masteredCount} من {TABLES.length} جداول. كل جدول بيفتح لما تتقن اللي قبله.
            </p>
            </div>
          </div>
          {ctaTable ? (
            <Link
              href={`/times-tables/${ctaTable.n}`}
              className="tactile-btn tactile-btn-primary min-h-[44px] px-4 py-2.5 rounded-2xl text-sm font-bold inline-flex items-center gap-2"
            >
              <Play className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>
                {focusTable
                  ? `راجع جدول ${ctaTable.n}`
                  : ctaTable.stepsDone > 0
                    ? `كمّل جدول ${ctaTable.n}`
                    : `ابدأ جدول ${ctaTable.n}`}
              </span>
            </Link>
          ) : state.allMastered && !state.certificate.earned ? (
            <Link
              href="/times-tables/final"
              className="tactile-btn tactile-btn-primary min-h-[44px] px-4 py-2.5 rounded-2xl text-sm font-bold inline-flex items-center gap-2"
            >
              <GraduationCap className="w-4 h-4" />
              <span>الاختبار الشامل</span>
            </Link>
          ) : null}
        </div>

        {focusTable && (
          <div
            data-testid="times-focus-banner"
            className="rounded-2xl border border-[#2457A7]/30 bg-[#2457A7]/10 px-4 py-3 text-sm font-extrabold text-[#2457A7] flex items-center gap-2"
          >
            <Target className="w-4 h-4 shrink-0" aria-hidden="true" /> ولي الأمر اختار جدول {state.focus} للمراجعة والتكرار عشان ما يتنسيش.
          </div>
        )}

        <div className="grid grid-cols-4 sm:grid-cols-6 lg:grid-cols-11 gap-2.5" data-testid="times-chips">
          {state.tables.map((t) => {
            const base =
              "min-h-[64px] rounded-2xl border-2 flex flex-col items-center justify-center gap-0.5 text-center font-extrabold transition-colors";
            if (!t.unlocked) {
              return (
                <div
                  key={t.n}
                  data-testid={`times-chip-${t.n}`}
                  data-state="locked"
                  className={`${base} bg-[#F2EADB]/60 border-[#E4D9C8] text-[#5C6370]/70`}
                  aria-label={`جدول ${t.n} مقفول`}
                >
                  <Lock className="w-4 h-4" />
                  <span className="text-lg">{t.n}</span>
                </div>
              );
            }
            return (
              <Link
                key={t.n}
                href={`/times-tables/${t.n}`}
                data-testid={`times-chip-${t.n}`}
                data-state={t.mastered ? "mastered" : "open"}
                className={`${base} ${
                  t.mastered
                    ? "bg-[#146B5E]/12 border-[#146B5E] text-[#146B5E]"
                    : "bg-[#FFFDF9] border-[#C44A20] text-[#C44A20]"
                }`}
              >
                {t.mastered ? <CheckCircle2 className="w-4 h-4" /> : <span className="text-[10px] font-bold">خطوة {Math.min(t.stepsDone + 1, 5)}/5</span>}
                <span className="text-lg">{t.n}</span>
              </Link>
            );
          })}
        </div>

        <div className={`grid gap-3 ${compact ? "grid-cols-1 min-[480px]:grid-cols-1 min-[480px]:grid-cols-2 lg:grid-cols-4" : "grid-cols-1 min-[480px]:grid-cols-2 lg:grid-cols-4"}`}>
          <HubAction
            href={canSpeed ? "/times-tables/speed" : undefined}
            icon={<Zap className="w-5 h-5" />}
            title="تحدي السرعة"
            sub={
              canSpeed
                ? state.focus > 0
                  ? `دقيقة من جدول ${state.focus}`
                  : state.speedBest > 0
                    ? `أحسن نتيجة: ${state.speedBest}`
                    : "دقيقة من الجداول اللي أتقنتها"
                : "أتقن جدول الأول"
            }
            testId="times-action-speed"
          />
          <HubAction
            href={state.reviewDue > 0 ? "/times-tables/review" : undefined}
            icon={<RefreshCcw className="w-5 h-5" />}
            title="مراجعة الجدول"
            sub={state.reviewDue > 0 ? `${state.reviewDue} عمليات محتاجة مراجعة` : "مفيش مراجعة النهارده"}
            testId="times-action-review"
          />
          <HubAction
            href={state.allMastered ? "/times-tables/final" : undefined}
            icon={<GraduationCap className="w-5 h-5" />}
            title="الاختبار الشامل"
            sub={state.allMastered ? (state.finalPassed ? "نجحت فيه ✅" : "جاهز تدخله") : "بعد ما تتقن كل الجداول"}
            testId="times-action-final"
          />
          <HubAction
            href={state.certificate.earned ? "/times-tables/certificate" : undefined}
            icon={<Award className="w-5 h-5" />}
            title="شهادة حافظ جدول الضرب"
            sub={state.certificate.earned ? "اعرض الشهادة" : "بعد النجاح في الاختبار الشامل"}
            testId="times-action-certificate"
          />
        </div>
      </div>
    </section>
  );
}

function HubAction({
  href,
  icon,
  title,
  sub,
  testId,
}: {
  href?: string;
  icon: React.ReactNode;
  title: string;
  sub: string;
  testId: string;
}) {
  const body = (
    <>
      <span className="w-10 h-10 rounded-xl bg-[#2457A7]/10 text-[#2457A7] flex items-center justify-center shrink-0">{icon}</span>
      <span className="min-w-0">
        <span className="block font-extrabold text-sm text-[#1F242B]">{title}</span>
        <span className="block text-[11px] font-bold text-[#5C6370]">{sub}</span>
      </span>
    </>
  );
  if (!href) {
    return (
      <div data-testid={testId} data-enabled="false" className="rounded-2xl border border-[#E4D9C8] bg-[#F2EADB]/50 p-3 flex items-center gap-2.5 opacity-70">
        {body}
      </div>
    );
  }
  return (
    <Link data-testid={testId} data-enabled="true" href={href} className="tactile-card tactile-card-interactive rounded-2xl p-3 flex items-center gap-2.5 min-h-[56px]">
      {body}
    </Link>
  );
}
