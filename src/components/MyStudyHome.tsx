"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  BookOpenCheck,
  CalendarCheck,
  CheckCircle2,
  Compass,
  ChevronLeft,
  ClipboardCheck,
  ClipboardList,
  Flame,
  GraduationCap,
  Lock,
  Map as MapIcon,
  MoonStar,
  Palette,
  PartyPopper,
  PlayCircle,
  ScrollText,
  Sparkles,
  Star,
  Swords,
  Target,
  LibraryBig,
  ListChecks,
  Sun,
  TrendingUp,
} from "lucide-react";
import dynamic from "next/dynamic";
import { useApp } from "./AppProvider";
import { NewBadge } from "./NewBadge";
import { ChildAvatarBadge } from "./ChildAvatarBadge";
import { SchoolWorldEntryCard } from "./SchoolWorldEntryCard";

// Secondary cards split out of the home bundle; they load after first paint.
const LevelsMapCard = dynamic(() => import("./LevelsMapCard").then((m) => m.LevelsMapCard));
const CertificatesCard = dynamic(() => import("./CertificatesCard").then((m) => m.CertificatesCard));
const DailyReminderCard = dynamic(() => import("./DailyReminderCard").then((m) => m.DailyReminderCard));
const ExamStudyPlanCard = dynamic(() => import("./ExamStudyPlanCard").then((m) => m.ExamStudyPlanCard));
const BedtimeReviewCard = dynamic(() => import("./BedtimeReviewCard").then((m) => m.BedtimeReviewCard));
const DictationCard = dynamic(() => import("./DictationCard").then((m) => m.DictationCard));
const WordStoryCard = dynamic(() => import("./WordStoryCard").then((m) => m.WordStoryCard));
const FamilyChallengeCard = dynamic(() => import("./FamilyChallengeCard").then((m) => m.FamilyChallengeCard));
const AutoCertificatesCard = dynamic(() => import("./AutoCertificatesCard").then((m) => m.AutoCertificatesCard));
import { PlanChips, stepHref, stepLabel, useTodayPlan } from "./StudyPlanCard";
import { quizDue, useParentQuizzes } from "./ParentQuizzesCard";
import { useFinalsSet } from "./FinalsRevisionCard";
import { midyearMessage, useMidyearBreak } from "./MidyearBreakCard";
import { useDailySummary } from "./ReviewTodayCard";
import { WordsOfTheDayCard, useWordsOfDay } from "./WordsOfTheDayCard";
import { GamificationPanel, useGamificationSummary } from "./GamificationPanel";
import { RewardsCelebration } from "./RewardsCelebration";
import { RetryCard } from "./RetryCard";
import { FocusTimerCard, MistakesCard, ParentRewardCard } from "./EightIdeasCards";
import { ProgressFeaturesCard, PushCard, ScheduleTodayCard, StudyToolsCard } from "./NextTenCards";
import { ProgressTenMoreCards, SmartReminderCard, TodayTenMoreTiles } from "./TenMoreCards";
import { TodayWowTiles } from "./WowCards";
import {
  HOME_TABS,
  buildQuickChips,
  buildTodayTasks,
  parseHomeTab,
  pickPrimaryTask,
  splitVisibleTasks,
  type ChallengeTaskInput,
  type HomeTab,
  type HomeTask,
} from "@/lib/my-study-home";

interface ChallengeHub {
  is_friday: boolean;
  challenges: Array<{ eligible: boolean; my_status: "new" | "started" | "done" }>;
}

const HOME_TAB_ICONS: Record<HomeTab, typeof CalendarCheck> = {
  today: Sun,
  subjects: LibraryBig,
  progress: TrendingUp,
};

const TASK_ICONS: Record<HomeTask["kind"], { Icon: typeof CalendarCheck; cls: string }> = {
  "parent-quiz": { Icon: ClipboardCheck, cls: "bg-[#7A4FB5]/12 text-[#7A4FB5]" },
  plan: { Icon: CalendarCheck, cls: "bg-[#E38B1F]/15 text-[#B45F06]" },
  season: { Icon: GraduationCap, cls: "bg-[#2457A7]/10 text-[#2457A7]" },
  "daily-review": { Icon: BookOpenCheck, cls: "bg-[#2457A7]/10 text-[#2457A7]" },
  words: { Icon: Sparkles, cls: "bg-[#146B5E]/12 text-[#146B5E]" },
  challenge: { Icon: Swords, cls: "bg-[#9A6B16]/12 text-[#9A6B16]" },
  exam: { Icon: ClipboardList, cls: "bg-[#7A4FB5]/12 text-[#7A4FB5]" },
};

/**
 * «مذاكرتي» reorganised: a compact greeting + one big «ابدأ / كمّل» button
 * answering «أعمل إيه دلوقتي؟», then three sticky sub-tabs —
 * النهارده (one prioritised task list) / موادي / تقدمي.
 * Every previous section and link lives in exactly one tab; nothing is
 * removed. KG students keep their own home (handled by the page).
 */
export function MyStudyHome({
  childSwitcher,
  subjects,
  mastery,
}: {
  childSwitcher: React.ReactNode;
  subjects: React.ReactNode;
  mastery: React.ReactNode;
}) {
  const { settings, stats, activeChild, kidsMode, teacherClassesEnabled } = useApp();
  const [tab, setTab] = useState<HomeTab>("today");
  const tabsRef = useRef<HTMLDivElement>(null);

  const plan = useTodayPlan();
  const quizzes = useParentQuizzes();
  const finals = useFinalsSet();
  const midyear = useMidyearBreak();
  const review = useDailySummary();
  const wordsState = useWordsOfDay();
  const { summary: gamification } = useGamificationSummary();
  const [challengeState, setChallengeState] = useState<{
    childId: string | undefined;
    hub: ChallengeHub | null;
  } | null>(null);
  const challengeLoaded = challengeState !== null && challengeState.childId === activeChild?.id;
  const challengeHub = challengeLoaded ? challengeState.hub : null;

  useEffect(() => {
    let alive = true;
    const childId = activeChild?.id;
    fetch("/api/learn/challenges", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => alive && setChallengeState({ childId, hub: j }))
      .catch(() => alive && setChallengeState({ childId, hub: null }));
    return () => {
      alive = false;
    };
  }, [activeChild?.id]);

  // Deep links: /?tab=subjects, /?tab=progress, /#subjects … (default today).
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setTab(parseHomeTab(params.get("tab") || window.location.hash));
  }, []);

  const selectTab = (next: HomeTab) => {
    setTab(next);
    const url = new URL(window.location.href);
    if (next === "today") url.searchParams.delete("tab");
    else url.searchParams.set("tab", next);
    url.hash = "";
    window.history.replaceState(null, "", url);
    tabsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const challenge: ChallengeTaskInput | null = useMemo(() => {
    if (!challengeHub) return null;
    const eligible = challengeHub.challenges.filter((c) => c.eligible);
    return {
      eligible: eligible.length,
      doneCount: eligible.filter((c) => c.my_status === "done").length,
      startedCount: eligible.filter((c) => c.my_status === "started").length,
      isFriday: challengeHub.is_friday,
    };
  }, [challengeHub]);

  const { pending, done } = useMemo(
    () =>
      buildTodayTasks({
        quizzes: (quizzes?.pending || []).map((q) => ({
          assignment_id: q.assignment_id,
          title: q.title,
          subject_name: q.subject_name,
          total: q.total,
          status: q.status,
          overdue: q.overdue,
          dueLabel: q.due_at ? (q.overdue ? "فات الموعد" : `لحد ${quizDue(q.due_at)}`) : null,
        })),
        quizzesAllDone: Boolean(quizzes && quizzes.pending.length === 0 && quizzes.done.length > 0),
        planItems: (plan?.items || []).map((it) => ({
          id: it.id,
          lessonName: it.lesson.name,
          subjectName: it.subject.name,
          overdue: it.overdue,
          done: it.status === "done",
          href: stepHref(it),
          actionLabel: stepLabel(it.progress?.nextStep ?? null),
        })),
        planEmptyLabel: plan
          ? plan.total === 0
            ? plan.isStudyDay
              ? "مفيش دروس في خطة النهارده 🎉"
              : "النهارده إجازة من الخطة 🌿"
            : null
          : null,
        finals:
          finals && finals.items.length > 0
            ? {
                subjectName: finals.subjectName,
                count: finals.items.length,
                done: finals.status === "done",
                focusLabel: finals.focusUnits[0] || null,
              }
            : null,
        midyear: midyear
          ? {
              state: midyear.state,
              count: midyear.set?.items.length ?? 0,
              done: midyear.set?.status === "done",
              message: midyearMessage(midyear),
            }
          : null,
        review: review.data
          ? {
              count: review.data.count,
              minutes: review.data.minutes,
              finishedToday: review.data.finishedToday,
              reviewedToday: review.data.reviewedToday,
            }
          : null,
        words: wordsState.data
          ? {
              total: wordsState.data.total,
              learned: wordsState.data.learned_count,
              isFriday: wordsState.data.is_friday,
              unitName: wordsState.data.unit?.name ?? null,
            }
          : null,
        challenge,
      }),
    [quizzes, plan, finals, midyear, review.data, wordsState.data, challenge]
  );

  const primary = pickPrimaryTask(pending);
  const chips = buildQuickChips({
    reviewCount: review.data?.count ?? 0,
    challenge,
    weakWordsCount: stats.weakWordsCount,
  });
  const corePendingCount = pending.filter((t) => t.kind !== "exam").length;
  const { visible, folded } = splitVisibleTasks(pending, kidsMode);
  const coreLoaded = Boolean(review.data || review.failed) && challengeLoaded;
  const planItemById = useMemo(
    () => new Map((plan?.items || []).map((it) => [`plan-${it.id}`, it])),
    [plan]
  );

  const goalPct = gamification
    ? gamification.goalPct ??
      Math.min(100, Math.round((gamification.xpToday / Math.max(1, gamification.dailyGoal)) * 100))
    : 0;
  const goalCurrent = gamification ? gamification.goalCurrent ?? gamification.xpToday : 0;
  const goalTarget = gamification ? gamification.goalTarget ?? gamification.dailyGoal : 0;
  const goalUnit = gamification?.dailyGoalType === "questions" ? "سؤال" : "XP";

  const openWords = () => {
    if (tab !== "today") selectTab("today");
    requestAnimationFrame(() => {
      const el = document.getElementById("words-of-the-day") as HTMLDetailsElement | null;
      if (el) {
        el.open = true;
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    });
  };

  const renderTask = (task: HomeTask) => {
    if (task.kind === "words") {
      return <WordsOfTheDayCard key={task.id} compact external={wordsState} />;
    }
    const { Icon, cls } = TASK_ICONS[task.kind];
    const planItem = planItemById.get(task.id);
    return (
      <div
        key={task.id}
        data-testid={`home-task-${task.kind}`}
        className={`tactile-card rounded-3xl flex flex-wrap items-center gap-3 ${kidsMode ? "p-4" : "p-3.5"} ${
          task.overdue ? "border-2 border-[#C44A20]/35" : ""
        } ${task.done ? "opacity-80" : ""}`}
      >
        <span className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${cls}`}>
          <Icon className="w-5 h-5" />
        </span>
        <div className="min-w-0 flex-1 basis-[calc(100%-3.5rem)] sm:basis-auto">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span
              className={`font-extrabold text-[#1F242B] ${kidsMode ? "text-base" : "text-sm sm:text-base"} ${
                task.done ? "line-through decoration-[#146B5E]/40" : ""
              }`}
            >
              {task.title}
            </span>
            {task.countLabel && (
              <span className="px-2 py-0.5 rounded-full bg-[#F2EADB] text-[11px] font-extrabold text-[#5C6370] whitespace-nowrap">
                {task.countLabel}
              </span>
            )}
            {task.overdue && (
              <span className="px-2 py-0.5 rounded-full bg-[#C44A20] text-white text-[11px] font-extrabold">
                فات الموعد
              </span>
            )}
          </div>
          {task.subtitle && (
            <p className="text-xs font-bold text-[#5C6370] mt-0.5 leading-relaxed">{task.subtitle}</p>
          )}
          {planItem?.progress && !task.done && plan && (
            <PlanChips p={planItem.progress} threshold={plan.threshold} />
          )}
        </div>
        {task.done ? (
          <Link
            href={task.href}
            className="flex items-center gap-1.5 shrink-0 text-sm font-extrabold text-[#146B5E] min-h-[44px] px-2"
            aria-label={`${task.title} — خلصت، ${task.actionLabel}`}
          >
            <CheckCircle2 className="w-6 h-6" />
            <span className="hidden sm:inline">{task.actionLabel}</span>
          </Link>
        ) : (
          <Link
            href={task.href}
            className={`tactile-btn w-full sm:w-auto shrink-0 justify-center whitespace-nowrap rounded-2xl font-extrabold inline-flex items-center gap-1.5 ${
              task.kind === "exam" ? "tactile-btn-soft" : "tactile-btn-primary"
            } ${kidsMode ? "px-5 py-3.5 text-base" : "px-4 py-2.5 text-sm"}`}
          >
            {task.actionLabel}
            <ChevronLeft className="w-4 h-4" />
          </Link>
        )}
      </div>
    );
  };

  return (
    <>
      <RewardsCelebration />
      {childSwitcher}

      {/* Compact greeting: who + today's goal + stars + streak in two small lines */}
      <section className="tactile-card rounded-3xl p-4 sm:p-5 mb-4 space-y-3" data-testid="home-greeting">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <h1 className="flex items-center gap-2.5 min-w-0">
            {activeChild?.avatar && <ChildAvatarBadge avatar={activeChild.avatar} size="lg" />}
            <span className="min-w-0">
              <span className={`block font-extrabold text-[#1F242B] leading-snug ${kidsMode ? "text-lg sm:text-xl" : "text-lg"}`}>
                أهلاً يا {activeChild?.name || settings.childName}!
              </span>
              {activeChild?.grade_level && (
                <span className="block text-xs font-bold text-[#5C6370]">{activeChild.grade_level}</span>
              )}
            </span>
          </h1>
          <div className="flex items-center gap-3 text-sm font-extrabold text-[#1F242B]">
            <span className="inline-flex items-center gap-1" title="مجموع النجوم">
              <Star className="w-4 h-4 fill-[#E6A817] text-[#E6A817]" />
              {stats.totalStars}
            </span>
            {(gamification?.streak ?? stats.streakDays) > 0 && (
              <span className="inline-flex items-center gap-1 text-[#C44A20]" title="سلسلة أيام المذاكرة">
                <Flame className="w-4 h-4" />
                {gamification?.streak ?? stats.streakDays} {(gamification?.streak ?? stats.streakDays) === 1 ? "يوم" : "أيام"}
              </span>
            )}
          </div>
        </div>

        {gamification && (
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#146B5E] shrink-0">
              <Target className="w-4 h-4" />
              هدف النهارده {goalCurrent}/{goalTarget} {goalUnit}
            </span>
            <div
              className="flex-1 h-2.5 rounded-full bg-[#F2EADB] overflow-hidden border border-[#E4D9C8]"
              role="progressbar"
              aria-valuenow={goalPct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="تقدم هدف النهارده"
            >
              <div className="h-full rounded-full bg-[#146B5E] transition-all" style={{ width: `${goalPct}%` }} />
            </div>
            {gamification.goalReachedToday && (
              <span className="inline-flex items-center gap-1 text-xs font-extrabold text-[#146B5E] shrink-0">
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>خلصته</span>
              </span>
            )}
          </div>
        )}

        {/* The one big answer to «أعمل إيه دلوقتي؟» */}
        {!coreLoaded ? (
          <div className={`rounded-3xl bg-[#F2EADB] animate-pulse ${kidsMode ? "h-[72px]" : "h-[60px]"}`} data-testid="home-primary-loading" />
        ) : primary ? (
          primary.kind === "words" ? (
            <button
              type="button"
              onClick={openWords}
              data-testid="home-primary"
              className={`tactile-btn tactile-btn-primary w-full rounded-3xl font-extrabold inline-flex items-center justify-center gap-2.5 cursor-pointer ${
                kidsMode ? "py-5 px-6 text-xl" : "py-4 px-6 text-lg"
              }`}
            >
              <PlayCircle className={kidsMode ? "w-7 h-7" : "w-6 h-6"} />
              <span className="min-w-0 text-center leading-snug">
                {primary.actionLabel}: {primary.title}
                {primary.countLabel ? ` (${primary.countLabel})` : ""}
              </span>
            </button>
          ) : (
            <Link
              href={primary.href}
              data-testid="home-primary"
              className={`tactile-btn tactile-btn-primary w-full rounded-3xl font-extrabold inline-flex items-center justify-center gap-2.5 ${
                kidsMode ? "py-5 px-6 text-xl" : "py-4 px-6 text-lg"
              }`}
            >
              <PlayCircle className={kidsMode ? "w-7 h-7" : "w-6 h-6"} />
              <span className="min-w-0 text-center leading-snug">
                {primary.started ? "كمّل" : primary.actionLabel}: {primary.title}
                {primary.countLabel ? ` (${primary.countLabel})` : ""}
              </span>
            </Link>
          )
        ) : (
          <button
            type="button"
            onClick={() => selectTab("subjects")}
            data-testid="home-primary-done"
            className={`tactile-btn tactile-btn-teal w-full rounded-3xl font-extrabold inline-flex items-center justify-center gap-2.5 cursor-pointer ${
              kidsMode ? "py-5 px-6 text-xl" : "py-4 px-6 text-lg"
            }`}
          >
            <PartyPopper className={kidsMode ? "w-7 h-7" : "w-6 h-6"} />
            <span className="min-w-0 text-center leading-snug">برافو! مفيش مهام مستنياك — استعرض موادي</span>
          </button>
        )}

        {chips.length > 0 && (
          <div className="flex flex-wrap gap-2" data-testid="home-quick-chips">
            {chips.map((chip) => (
              <Link
                key={chip.id}
                href={chip.href}
                className="px-3.5 py-2 rounded-full bg-[#FAF6EE] border border-[#E4D9C8] text-xs sm:text-sm font-extrabold text-[#1F242B] inline-flex items-center gap-1.5 min-h-[40px]"
              >
                {chip.id === "review" && <BookOpenCheck className="w-4 h-4 text-[#2457A7]" />}
                {chip.id === "challenge" && <Swords className="w-4 h-4 text-[#9A6B16]" />}
                {chip.id === "weak-words" && <Sparkles className="w-4 h-4 text-[#C44A20]" />}
                {chip.label}
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* School-world optional game mode entry card */}
      <div className="mb-3">
        <SchoolWorldEntryCard />
      </div>

      {/* Discover strip: any feature by name, one tap from home. */}
      <Link
        href="/discover"
        data-testid="home-discover-strip"
        className="ds-card ds-card-interactive mb-4 flex items-center gap-3 p-3.5"
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#146B5E]/12 text-[#146B5E]">
          <Compass className="h-5 w-5" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2 font-extrabold text-[#1F242B] text-sm sm:text-base">
            اكتشف كل الميزات <NewBadge featureId="feature-search" />
          </span>
          <span className="block text-xs font-bold text-[#5C6370]">ابحث عن أي ميزة بالاسم ووصلها على طول</span>
        </span>
        <ChevronLeft className="h-4 w-4 shrink-0 text-[#2457A7]" aria-hidden="true" />
      </Link>

      {/* Sticky sub-tabs */}
      <div
        ref={tabsRef}
        className="sticky top-[68px] z-30 -mx-[16px] px-[16px] sm:-mx-[24px] sm:px-[24px] py-2 bg-[#FAF6EE]/95 backdrop-blur-md scroll-mt-[68px]"
      >
        <div className="flex gap-1.5 p-1.5 rounded-3xl bg-[#F2EADB] border border-[#E4D9C8]" role="tablist" aria-label="أقسام مذاكرتي">
          {HOME_TABS.map((t) => {
            const active = tab === t.id;
            const TabIcon = HOME_TAB_ICONS[t.id];
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`home-tab-${t.id}`}
                onClick={() => selectTab(t.id)}
                className={`flex-1 min-w-0 px-1 rounded-2xl font-extrabold inline-flex items-center justify-center gap-1 sm:gap-2 cursor-pointer transition-colors ${
                  kidsMode ? "py-3.5 text-[14px] min-[400px]:text-[15px] sm:text-base" : "py-3 text-sm sm:text-base"
                } ${active ? "bg-[#1F242B] text-[#FFFDF9] shadow-sm" : "text-[#5C6370] hover:text-[#1F242B]"}`}
              >
                <TabIcon className="hidden min-[400px]:block w-4 h-4 sm:w-5 sm:h-5 shrink-0" aria-hidden="true" />
                <span className="truncate">{t.label}</span>
                {t.id === "today" && corePendingCount > 0 && (
                  <span
                    className={`min-w-[22px] h-[22px] px-1 rounded-full text-xs font-extrabold flex items-center justify-center ${
                      active ? "bg-[#C44A20] text-[#FFFDF9]" : "bg-[#C44A20]/12 text-[#C44A20]"
                    }`}
                  >
                    {corePendingCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {tab === "today" && (
        <section className="space-y-3 pb-4" data-testid="home-panel-today" role="tabpanel">
          <Link
            href="/exam-tomorrow"
            data-testid="exam-tomorrow-strip"
            className="tactile-card tactile-card-interactive flex items-center gap-3 rounded-3xl p-3.5"
          >
            <span className="w-10 h-10 rounded-2xl bg-[#7A4FB5]/12 text-[#7A4FB5] flex items-center justify-center shrink-0">
              <MoonStar className="w-5 h-5" aria-hidden="true" />
            </span>
            <span className="flex-1 min-w-0">
              <span className="flex items-center gap-1.5 font-extrabold text-[#1F242B] text-sm sm:text-base">
                وضع امتحان الغد <NewBadge featureId="exam-tomorrow" />
              </span>
              <span className="block text-xs font-bold text-[#5C6370]">ليلة الامتحان؟ خطة مركزة من أضعف نقاطك بس</span>
            </span>
            <ChevronLeft className="w-4 h-4 text-[#2457A7] shrink-0" />
          </Link>
          {plan?.lockActive && (
            <div className="rounded-3xl bg-[#FFF1D6] border border-[#E38B1F]/45 px-4 py-3 text-sm font-extrabold text-[#8A4B00] flex items-center gap-2">
              <Lock className="w-4 h-4 shrink-0" />
              الألعاب مقفولة لحد ما تخلّص خطة النهارده (فاضل {plan.total - plan.done})
            </div>
          )}

          {review.failed && <RetryCard title="مراجعة اليوم" onRetry={review.retry} />}

          {!coreLoaded ? (
            <div className="space-y-3" data-testid="home-tasks-loading">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-[76px] rounded-3xl bg-[#F2EADB]/70 animate-pulse" />
              ))}
            </div>
          ) : (
            <>
              {visible.map(renderTask)}

              {folded.length > 0 && (
                <details className="group">
                  <summary className="tactile-card rounded-3xl p-4 cursor-pointer list-none flex items-center justify-between gap-3 font-extrabold text-[#1F242B] min-h-[56px]">
                    <span className="inline-flex items-center gap-2">
                      <ListChecks className="w-5 h-5 text-[#2457A7]" />
                      باقي مهام النهارده ({folded.length})
                    </span>
                    <span className="text-xs font-bold text-[#2457A7] group-open:hidden">شوفها</span>
                    <span className="text-xs font-bold text-[#2457A7] hidden group-open:inline">اقفل</span>
                  </summary>
                  <div className="space-y-3 mt-3">{folded.map(renderTask)}</div>
                </details>
              )}

              {done.length > 0 && (
                <details className="group" data-testid="home-done-fold">
                  <summary className="tactile-card rounded-3xl p-4 cursor-pointer list-none flex items-center justify-between gap-3 font-extrabold text-[#146B5E] min-h-[56px]">
                    <span className="inline-flex items-center gap-2">
                      <CheckCircle2 className="w-5 h-5" />
                      خلصت النهارده ({done.length})
                    </span>
                    <span className="text-xs font-bold text-[#2457A7] group-open:hidden">شوفها</span>
                    <span className="text-xs font-bold text-[#2457A7] hidden group-open:inline">اقفل</span>
                  </summary>
                  <div className="space-y-3 mt-3">{done.map(renderTask)}</div>
                </details>
              )}
            </>
          )}

          {/* «جدولي» compact: strip link, or small card when an appointment is today */}
          <ScheduleTodayCard />

          {/* Small levels strip → full map lives in «تقدمي» */}
          {gamification && (
            <button
              type="button"
              onClick={() => selectTab("progress")}
              data-testid="home-levels-strip"
              className="tactile-card tactile-card-interactive w-full rounded-3xl p-4 flex items-center gap-3 text-right cursor-pointer"
            >
              <span className="w-11 h-11 rounded-2xl bg-[#146B5E]/12 text-[#146B5E] flex items-center justify-center shrink-0">
                <MapIcon className="w-5 h-5" />
              </span>
              <span className="flex-1 min-w-0">
                <span className="block font-extrabold text-[#1F242B] text-sm sm:text-base">
                  خريطة المستويات — إنت في المستوى {gamification.level}
                </span>
                <span className="mt-1.5 block h-2 rounded-full bg-[#F2EADB] overflow-hidden border border-[#E4D9C8]">
                  <span
                    className="block h-full rounded-full bg-[#E6A817] transition-all"
                    style={{ width: `${gamification.levelProgress}%` }}
                  />
                </span>
              </span>
              <span className="text-xs font-extrabold text-[#2457A7] shrink-0 inline-flex items-center gap-1">
                تقدمي <ChevronLeft className="w-4 h-4" />
              </span>
            </button>
          )}

          {kidsMode ? (
            /* الوضع البسيط: البطاقات الثانوية مطوية ورا دوسة واحدة،
               عشان شاشة الصغيرين تفضل هادية ومركزة على مهام النهارده. */
            <details className="group" data-testid="home-simple-more">
              <summary className="ds-card flex min-h-[56px] cursor-pointer list-none items-center justify-between gap-3 p-4 font-extrabold text-[#1F242B]">
                <span className="inline-flex items-center gap-2">
                  <Sparkles className="h-5 w-5 text-[#146B5E]" aria-hidden="true" />
                  ألعاب وميزات أكتر
                  <NewBadge featureId="simple-mode" />
                </span>
                <span className="text-xs font-bold text-[#2457A7] group-open:hidden">شوفها</span>
                <span className="hidden text-xs font-bold text-[#2457A7] group-open:inline">اقفل</span>
              </summary>
              <div className="mt-3 space-y-3">
                <TodayTenMoreTiles />
                <TodayWowTiles />
                <ExamStudyPlanCard />
                <ParentRewardCard />
                <MistakesCard />
                <DictationCard />
                <WordStoryCard />
                <FamilyChallengeCard variant="child" />
                <FocusTimerCard />
                <BedtimeReviewCard />
              </div>
            </details>
          ) : (
            <>
              <TodayTenMoreTiles />
              <TodayWowTiles />
              <ExamStudyPlanCard />
              <ParentRewardCard />
              <MistakesCard />
              <DictationCard />
              <WordStoryCard />
              <FamilyChallengeCard variant="child" />
              <FocusTimerCard />
              <BedtimeReviewCard />
            </>
          )}
        </section>
      )}

      {tab === "subjects" && (
        <section className="pb-4" data-testid="home-panel-subjects" role="tabpanel">
          <StudyToolsCard />
          {subjects}
        </section>
      )}

      {tab === "progress" && (
        <section className="pb-4" data-testid="home-panel-progress" role="tabpanel">
          <div className="flex items-center justify-between gap-3 mb-3">
            <h2 className="text-lg sm:text-xl font-extrabold text-[#1F242B] flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-[#146B5E]" />
              تقدمي
            </h2>
            <Link href="/levels" className="text-xs sm:text-sm font-bold text-[#2457A7] hover:underline inline-flex items-center gap-1 min-h-[44px]">
              صفحة المستويات <ChevronLeft className="w-4 h-4" />
            </Link>
          </div>
          <Link
            href="/levels#student-settings"
            data-testid="student-settings-link-progress"
            className="tactile-card tactile-card-interactive mb-4 flex min-h-[76px] items-center gap-3 rounded-3xl p-4 text-right"
          >
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#7A4FB5]/12 text-[#7A4FB5]">
              <Palette className="h-6 w-6" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="font-extrabold text-[#1F242B]">إعداداتي ومظهر رفيق</span>
              <span className="mt-0.5 block text-sm font-bold text-[#5C6370]">
                غيّر الثيم: ريترو أو كرتوني أو أنمي، وظبّط الصوت وشكل التطبيق
              </span>
            </span>
            <ChevronLeft className="h-5 w-5 shrink-0 text-[#7A4FB5]" aria-hidden="true" />
          </Link>
          <Link
            href="/my-history"
            data-testid="my-history-link-progress"
            className="tactile-card tactile-card-interactive mb-4 flex min-h-[76px] items-center gap-3 rounded-3xl p-4 text-right"
          >
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#2457A7]/12 text-[#2457A7]">
              <ScrollText className="h-6 w-6" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-2 font-extrabold text-[#1F242B]">
                سجلي 📜 <NewBadge featureId="student-history" />
              </span>
              <span className="mt-0.5 block text-sm font-bold text-[#5C6370]">
                شوف كل امتحاناتك وتحدياتك وتدريباتك ودرجاتك ونقطك
              </span>
            </span>
            <ChevronLeft className="h-5 w-5 shrink-0 text-[#2457A7]" aria-hidden="true" />
          </Link>
          {teacherClassesEnabled && (
            <Link
              href="/my-class"
              data-testid="my-class-link-progress"
              className="tactile-card tactile-card-interactive mb-4 flex min-h-[76px] items-center gap-3 rounded-3xl p-4 text-right"
            >
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#146B5E]/12 text-[#146B5E]">
                <GraduationCap className="h-6 w-6" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2 font-extrabold text-[#1F242B]">
                  فصلي 🏫 <NewBadge featureId="my-class" />
                </span>
                <span className="mt-0.5 block text-sm font-bold text-[#5C6370]">
                  فصل مدرسك: كويزات الفصل ولوحة الشرف وترتيبك
                </span>
              </span>
              <ChevronLeft className="h-5 w-5 shrink-0 text-[#146B5E]" aria-hidden="true" />
            </Link>
          )}
          <ProgressFeaturesCard />
          <ProgressTenMoreCards />
          <LevelsMapCard variant="full" />
          <GamificationPanel badgesFolded celebrate={false} />
          {mastery}
          <AutoCertificatesCard variant="child" />
          <CertificatesCard />
          <DailyReminderCard />
          <SmartReminderCard />
          <PushCard />
        </section>
      )}
    </>
  );
}
