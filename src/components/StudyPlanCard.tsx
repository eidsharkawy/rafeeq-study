"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AlertTriangle, BookOpen, CalendarCheck, CheckCircle2, ChevronLeft, ClipboardCheck, Flame, Lock, PartyPopper, PlayCircle } from "lucide-react";
import type { ItemProgress, PlanItemView, TodayPayload } from "@/lib/study-plan";
import { useApp } from "./AppProvider";

/** Shared (short-lived) cache so the home card, the banner and the lock gate don't each hit the API. */
let cache: { at: number; key: string; promise: Promise<TodayPayload | null> } | null = null;

function loadPlan(key: string, force: boolean): Promise<TodayPayload | null> {
  if (!force && cache && cache.key === key && Date.now() - cache.at < 4000) return cache.promise;
  const promise = fetch("/api/plan/today", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => (j && j.plan ? (j.plan as TodayPayload) : null))
    .catch(() => null);
  cache = { at: Date.now(), key, promise };
  return promise;
}

/** Today's plan for the signed-in child. null while loading, or when no plan is on for this child. */
export function useTodayPlan(): TodayPayload | null {
  const { studentAuthenticated, authenticated, activeChild } = useApp();
  const pathname = usePathname();
  // Fetch state is tagged with its key: a new key derives back to null
  // during render instead of the effect clearing the previous plan.
  const fetchKey =
    studentAuthenticated && !authenticated ? `${activeChild?.id || "me"}|${pathname}` : null;
  const [loaded, setLoaded] = useState<{ key: string; plan: TodayPayload | null } | null>(null);
  useEffect(() => {
    if (fetchKey === null) return;
    let active = true;
    loadPlan(activeChild?.id || "me", false).then(
      (p) => active && setLoaded({ key: fetchKey, plan: p })
    );
    return () => {
      active = false;
    };
  }, [fetchKey, activeChild?.id]);
  return loaded && loaded.key === fetchKey ? loaded.plan : null;
}

export function stepHref(item: PlanItemView): string {
  const id = item.lesson.id;
  const step = item.progress?.nextStep;
  if (step === "quiz") return `/play/${id}/subject-quiz`;
  if (step === "cards") return `/play/${id}/concept-cards`;
  if (step === "words") return `/play/${id}/vocab-mcq`;
  return `/folder/${id}`;
}
export function stepLabel(step: ItemProgress["nextStep"]): string {
  if (step === "summary") return "اقرا الملخص";
  if (step === "quiz") return "حل الأسئلة";
  if (step === "cards") return "راجع البطاقات";
  if (step === "words") return "تدرّب";
  return "ابدأ";
}

export function PlanChips({ p, threshold }: { p: ItemProgress; threshold: number }) {
  const chip = (ok: boolean, text: string) => (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold border ${
        ok ? "bg-[#E4F3EE] border-[#146B5E]/30 text-[#146B5E]" : "bg-[#FFF8EC] border-[#E4D9C8] text-[#5C6370]"
      }`}
    >
      {ok ? <CheckCircle2 className="w-3 h-3" /> : <span className="w-2 h-2 rounded-full bg-[#C9BBA4]" />}
      {text}
    </span>
  );
  return (
    <div className="flex flex-wrap gap-1.5 mt-1.5">
      {p.needSummary && chip(p.summaryDone, "الملخص")}
      {p.needQuiz && chip(p.quizOk, p.quizBest !== null ? `الأسئلة ${p.quizBest}% (المطلوب ${threshold}%)` : `الأسئلة (المطلوب ${threshold}%)`)}
      {p.needCards && chip(p.cardsDone, "البطاقات")}
      {p.needWords && chip(p.wordsDone, "التدريب")}
    </div>
  );
}

/** «خطة النهارده»: top of the child's home. */
export function TodayPlanCard() {
  const plan = useTodayPlan();
  if (!plan) return null;
  const pct = plan.total ? Math.round((plan.done / plan.total) * 100) : 100;

  if (plan.total === 0) {
    return (
      <section className="mb-6" data-testid="plan-card">
        <div className="tactile-card rounded-3xl p-4 flex items-center justify-between gap-3 border-2 border-[#146B5E]/20">
          <span className="flex items-center gap-2 font-extrabold text-[#1F242B]">
            <CalendarCheck className="w-5 h-5 text-[#146B5E]" /> خطة النهارده
          </span>
          <span className="text-xs font-bold text-[#146B5E]">{plan.isStudyDay ? "مفيش دروس في خطة النهارده 🎉" : "النهارده إجازة من الخطة 🌿"}</span>
        </div>
      </section>
    );
  }

  return (
    <section className="mb-6 space-y-3" data-testid="plan-card">
      <div className={`tactile-card rounded-3xl overflow-hidden border-2 ${plan.allDone ? "border-[#146B5E]/35" : "border-[#E38B1F]/45"}`}>
        {plan.allDone ? (
          <div className="px-5 py-3 bg-[#E4F3EE] text-[#146B5E] font-extrabold text-sm flex items-center gap-2" data-testid="plan-done-banner">
            <PartyPopper className="w-5 h-5" /> برافو! خلّصت خطة النهارده
          </div>
        ) : (
          <div className="px-5 py-3 bg-[#FFF1D6] text-[#8A4B00] font-extrabold text-sm flex items-center gap-2" data-testid="plan-banner">
            <AlertTriangle className="w-5 h-5" />
            {plan.lockActive
              ? `الألعاب مقفولة لحد ما تخلّص خطة النهارده (فاضل ${plan.total - plan.done})`
              : `لسه فاضل ${plan.total - plan.done} ${plan.total - plan.done === 1 ? "درس" : "دروس"} في خطة النهارده. خلّصها الأول!`}
          </div>
        )}
        <div className="p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg sm:text-xl font-extrabold text-[#1F242B] flex items-center gap-2">
              <CalendarCheck className="w-6 h-6 text-[#E38B1F]" /> خطة النهارده
            </h2>
            <div className="flex items-center gap-3 text-xs font-bold text-[#5C6370]">
              {plan.streak > 0 && (
                <span className="inline-flex items-center gap-1 text-[#C44A20]">
                  <Flame className="w-4 h-4" /> {plan.streak} {plan.streak === 1 ? "يوم" : "أيام"} ورا بعض
                </span>
              )}
              <span dir="ltr">{plan.done} / {plan.total}</span>
            </div>
          </div>
          <div className="h-3 rounded-full bg-[#F2EADB] overflow-hidden" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full rounded-full bg-gradient-to-l from-[#146B5E] to-[#3FB59A] transition-all" style={{ width: `${pct}%` }} />
          </div>
          <ul className="space-y-2.5">
            {plan.items.map((it) => {
              const done = it.status === "done";
              return (
                <li key={it.id} data-testid="plan-item" className={`rounded-2xl border p-3.5 flex items-center justify-between gap-3 ${done ? "bg-[#F1F9F6] border-[#146B5E]/20" : it.overdue ? "bg-[#FFF3F0] border-[#C44A20]/30" : "bg-[#FFFDF9] border-[#E4D9C8]"}`}>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center flex-wrap gap-1.5 text-[11px] font-bold">
                      <span className="px-2 py-0.5 rounded-full text-white" style={{ background: it.subject.color }}>{it.subject.name.length > 26 ? `${it.subject.name.slice(0, 26)}…` : it.subject.name}</span>
                      {it.overdue && <span className="px-2 py-0.5 rounded-full bg-[#C44A20] text-white">متأخر</span>}
                    </div>
                    <p className={`font-extrabold text-sm sm:text-base mt-1 leading-snug ${done ? "text-[#146B5E] line-through decoration-[#146B5E]/40" : "text-[#1F242B]"}`}>{it.lesson.name}</p>
                    {it.progress && !done && <PlanChips p={it.progress} threshold={plan.threshold} />}
                  </div>
                  {done ? (
                    <CheckCircle2 className="w-7 h-7 text-[#146B5E] shrink-0" aria-label="خلّصت" />
                  ) : (
                    <Link href={stepHref(it)} data-testid="plan-start" className="tactile-btn tactile-btn-primary px-4 py-2.5 rounded-2xl text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 shrink-0">
                      <PlayCircle className="w-4 h-4" />
                      {stepLabel(it.progress?.nextStep ?? null)}
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
          {plan.parentQuizzes.length > 0 && (
            <div className="rounded-2xl border border-[#7A4FB5]/25 bg-[#F7F2FC] p-3.5 space-y-2" data-testid="plan-quizzes">
              <p className="text-xs font-extrabold text-[#7A4FB5] flex items-center gap-1.5">
                <ClipboardCheck className="w-4 h-4" /> اختبارات من ولي الأمر (مش داخلة في الخطة)
              </p>
              {plan.parentQuizzes.slice(0, 3).map((q) => (
                <Link key={q.assignment_id} href="/quizzes" className="flex items-center justify-between gap-2 text-sm font-bold text-[#1F242B]">
                  <span className="truncate">{q.title}{q.overdue ? " · متأخر" : ""}</span>
                  <ChevronLeft className="w-4 h-4 text-[#7A4FB5] shrink-0" />
                </Link>
              ))}
            </div>
          )}
          <p className="text-[11px] text-[#5C6370] leading-relaxed flex items-start gap-1.5">
            <BookOpen className="w-3.5 h-3.5 mt-0.5 shrink-0" />
            الدرس بيتحسب لما تفتح الملخص وتجاوب على أسئلته بنسبة {plan.threshold}% على الأقل.
          </p>
        </div>
      </div>
    </section>
  );
}

/** Slim banner on every kid page except home (home has the full card). */
export function PlanBanner() {
  const plan = useTodayPlan();
  const pathname = usePathname();
  if (!plan || plan.allDone || plan.total === 0 || pathname === "/") return null;
  return (
    <div className="max-w-[1200px] 2xl:max-w-[1488px] w-full mx-auto px-[16px] sm:px-[24px] pt-[12px]" data-testid="plan-slim-banner">
      <Link href="/" className="flex items-center justify-between gap-2 rounded-2xl bg-[#FFF1D6] border border-[#E38B1F]/40 px-4 py-2.5 text-xs sm:text-sm font-extrabold text-[#8A4B00]">
        <span className="flex items-center gap-2"><CalendarCheck className="w-4 h-4" /> لسه فاضل {plan.total - plan.done} من خطة النهارده</span>
        <span className="inline-flex items-center gap-1">افتح الخطة <ChevronLeft className="w-4 h-4" /></span>
      </Link>
    </div>
  );
}

/** Used by AppShell: when the parent turned the lock on, games / challenges / exam stay closed, except today's open lessons. */
const LOCKED_PREFIXES = ["/play", "/daily-review", "/challenges", "/exam", "/weak-words", "/times-tables", "/review"];

export function PlanLockGate({ children }: { children: React.ReactNode }) {
  const plan = useTodayPlan();
  const pathname = usePathname() || "";
  const allowFolderId = pathname.startsWith("/play/") ? pathname.split("/")[2] : "";
  const locked = LOCKED_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  if (plan && plan.lockActive && locked && !(allowFolderId && plan.openLessonIds.includes(allowFolderId))) {
    return (
      <div className="tactile-card rounded-3xl p-8 text-center space-y-4 max-w-xl mx-auto mt-6" data-testid="plan-lock">
        <Lock className="w-10 h-10 mx-auto text-[#E38B1F]" />
        <h2 className="text-xl font-extrabold text-[#1F242B]">الألعاب مقفولة لحد ما تخلّص خطة النهارده</h2>
        <p className="text-sm text-[#5C6370] font-bold">فاضل {plan.total - plan.done} من {plan.total}. خلّصهم وبعدين العب براحتك.</p>
        <Link href="/" className="tactile-btn tactile-btn-primary px-6 py-3 rounded-2xl font-extrabold inline-flex items-center gap-2">
          <CalendarCheck className="w-5 h-5" /> روح لخطة النهارده
        </Link>
      </div>
    );
  }
  return <>{children}</>;
}
