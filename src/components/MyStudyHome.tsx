"use client";

import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  Baby,
  BookOpenCheck,
  CalendarCheck,
  CheckCircle2,
  Compass,
  ChevronLeft,
  ClipboardCheck,
  ClipboardList,
  Flame,
  Gamepad2,
  GraduationCap,
  Lock,
  Map as MapIcon,
  MoonStar,
  Palette,
  PartyPopper,
  ScrollText,
  Sparkles,
  Star,
  Swords,
  Target,
  Type,
  Volume2,
  VolumeX,
  LibraryBig,
  Library,
  ListChecks,
  LogOut,
  Moon,
  NotebookPen,
  Settings,
  ShieldCheck,
  Sun,
  TrendingUp,
} from "lucide-react";
import dynamic from "next/dynamic";
import { useApp } from "./AppProvider";
import { NewBadge } from "./NewBadge";
import { ChildAvatarBadge } from "./ChildAvatarBadge";
import { SchoolWorldEntryCard } from "./SchoolWorldEntryCard";
import { SCHOOL_WORLD_ROUTE } from "@/lib/school-world";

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
  buildQuickChips,
  buildTodayTasks,
  parseHomeTab,
  pickPrimaryTask,
  splitVisibleTasks,
  type ChallengeTaskInput,
  type HomeTask,
} from "@/lib/my-study-home";

interface ChallengeHub {
  is_friday: boolean;
  challenges: Array<{ eligible: boolean; my_status: "new" | "started" | "done" }>;
}

// Desktop (xl+) keeps secondary home cards open; phone/tablet folds
// them. Server snapshot is folded, so hydration never mismatches.
function subscribeDesktop(onChange: () => void) {
  const mq = window.matchMedia("(min-width: 1280px)");
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}
function desktopSnapshot() {
  return window.matchMedia("(min-width: 1280px)").matches;
}
function foldedSnapshot() {
  return false;
}
function noSubscribe() {
  return () => {};
}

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
 * «مذاكرتي» as a phone/tablet app dashboard: one-line greeting, one
 * compact progress strip (goal + XP + streak + stars), today's mission
 * as a medium card, four big shortcuts, then subjects as short visual
 * cards — all reachable in the first screen. What remains (today's
 * task list / progress) sits under one small segmented control instead
 * of a second tab bar competing with the bottom navigation. Secondary
 * cards fold behind «ألعاب وميزات أكتر» below xl. Every previous
 * section and link is still reachable; nothing is removed. KG
 * students keep their own home (handled by the page).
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
  const {
    settings,
    stats,
    activeChild,
    kidsMode,
    teacherClassesEnabled,
    authenticated,
    studentAuthenticated,
    studentLogout,
    parentLogout,
    theme,
    toggleTheme,
    fontScale,
    cycleFontScale,
    soundMuted,
    toggleMute,
    toggleKidsMode,
    setGameMode,
  } = useApp();
  // The deep-link tab (?tab= / #hash) is an external (URL) value: read it
  // as an external store; explicit tab clicks override it for the session.
  const urlTab = useSyncExternalStore(
    noSubscribe,
    () => parseHomeTab(new URLSearchParams(window.location.search).get("tab") || window.location.hash),
    () => "today" as const
  );
  const [tabOverride, setTabOverride] = useState<"today" | "progress" | null>(null);
  const tab: "today" | "progress" = tabOverride ?? (urlTab === "progress" ? "progress" : "today");
  const setTab = (next: "today" | "progress") => setTabOverride(next);
  const tabsRef = useRef<HTMLDivElement>(null);
  const subjectsRef = useRef<HTMLElement>(null);
  // Secondary cards: folded on phone/tablet, open on desktop (xl+),
  // unless the student toggled them either way.
  const desktopMoreOpen = useSyncExternalStore(subscribeDesktop, desktopSnapshot, foldedSnapshot);
  const [moreOpenOverride, setMoreOpenOverride] = useState<boolean | null>(null);
  const moreOpen = moreOpenOverride ?? desktopMoreOpen;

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

  const scrollToSubjects = () => {
    subjectsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  // Deep links: /?tab=subjects scrolls to the subjects section (it is
  // part of the dashboard now, not a panel), /?tab=progress opens
  // «تقدمي», anything else lands on today's tasks.
  useEffect(() => {
    if (urlTab !== "subjects") return;
    requestAnimationFrame(() =>
      subjectsRef.current?.scrollIntoView({ block: "start" })
    );
  }, [urlTab]);

  const selectTab = (next: "today" | "progress") => {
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

  const shortcuts: Array<{
    id: string;
    href: string;
    label: string;
    sub: string;
    icon: typeof CalendarCheck;
    cls: string;
    badge?: number;
    onClick?: () => void;
  }> = [
    {
      id: "review",
      href: "/daily-review",
      label: "مراجعة اليوم",
      sub: "بطاقات اليوم",
      icon: CalendarCheck,
      cls: "bg-[#2457A7]/10 text-[#2457A7]",
      badge: review.data?.count,
    },
    {
      id: "homework",
      href: "/homework",
      label: "حل الواجب",
      sub: "صوّر وحل",
      icon: NotebookPen,
      cls: "bg-[#7A4FB5]/12 text-[#7A4FB5]",
    },
    {
      id: "play",
      href: SCHOOL_WORLD_ROUTE,
      label: "العب",
      sub: "عالم المدرسة",
      icon: Gamepad2,
      cls: "bg-[#146B5E]/12 text-[#146B5E]",
      // Same entry behaviour as SchoolWorldEntryCard: persist game
      // mode, then navigate (the full card folds in today's panel).
      onClick: () => void setGameMode(true),
    },
    {
      id: "library",
      href: "/library",
      label: "المكتبة",
      sub: "كتبك ودروسك",
      icon: Library,
      cls: "bg-[#E6A817]/15 text-[#9A6B16]",
    },
  ];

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
        className={`tactile-card rounded-3xl flex flex-wrap items-center gap-3 ${kidsMode ? "p-3.5" : "p-3"} ${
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
            <p className="text-xs font-bold text-[#5C6370] mt-0.5 leading-relaxed line-clamp-2">{task.subtitle}</p>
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
            } ${kidsMode ? "px-5 py-3.5 text-base" : "px-4 py-2.5 text-sm min-h-[44px]"}`}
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

      {/* App dashboard, first screen: one-line greeting, one compact
          progress strip, today's mission, four shortcuts, subjects.
          Everything else folds below the small segmented control. */}
      <section className="mb-3" data-testid="home-greeting">
        <h1 className="flex items-center gap-2 min-w-0">
          {activeChild?.avatar && <ChildAvatarBadge avatar={activeChild.avatar} size="md" />}
          <span className="min-w-0 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className={`font-extrabold text-[#1F242B] leading-snug ${kidsMode ? "text-lg" : "text-[17px] sm:text-lg"}`}>
              أهلاً يا {activeChild?.name || settings.childName}!
            </span>
            {activeChild?.grade_level && (
              <span className="shrink-0 text-[11px] font-bold text-[#5C6370]">{activeChild.grade_level}</span>
            )}
          </span>
        </h1>

        {/* One strip: today's goal + XP + streak + stars. */}
        <div className="tactile-card mt-2 flex items-center gap-2.5 rounded-2xl px-3 py-2.5" data-testid="home-progress-strip">
          {gamification ? (
            <>
              <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-extrabold text-[#146B5E]">
                <Target className="h-4 w-4" aria-hidden="true" />
                هدف اليوم {goalCurrent}/{goalTarget} {goalUnit}
              </span>
              <div
                className="h-2.5 min-w-[48px] flex-1 overflow-hidden rounded-full border border-[#E4D9C8] bg-[#F2EADB]"
                role="progressbar"
                aria-valuenow={goalPct}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="تقدم هدف النهارده"
              >
                <div className="h-full rounded-full bg-[#146B5E] transition-all" style={{ width: `${goalPct}%` }} />
              </div>
              {gamification.goalReachedToday && (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[#146B5E]" aria-label="خلصت هدف اليوم" />
              )}
              <span className="hidden shrink-0 items-center gap-1 text-xs font-extrabold text-[#7A4FB5] min-[430px]:inline-flex" title="نقاط خبرة النهارده">
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                {gamification.xpToday} XP
              </span>
            </>
          ) : (
            <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-extrabold text-[#146B5E]">
              <Target className="h-4 w-4" aria-hidden="true" />
              هدف اليوم
            </span>
          )}
          {(gamification?.streak ?? stats.streakDays) > 0 && (
            <span className="inline-flex shrink-0 items-center gap-1 text-xs font-extrabold text-[#C44A20]" title="سلسلة أيام المذاكرة">
              <Flame className="h-4 w-4" aria-hidden="true" />
              {gamification?.streak ?? stats.streakDays}
            </span>
          )}
          <span className="inline-flex shrink-0 items-center gap-1 text-xs font-extrabold text-[#1F242B]" title="مجموع النجوم">
            <Star className="h-4 w-4 fill-[#E6A817] text-[#E6A817]" aria-hidden="true" />
            {stats.totalStars}
          </span>
        </div>
      </section>

      {/* Today's mission: one medium card, not a giant CTA. */}
      {!coreLoaded ? (
        <div className="mb-3 h-[84px] animate-pulse rounded-3xl bg-[#F2EADB]" data-testid="home-primary-loading" />
      ) : primary ? (
        <div className="tactile-card mb-3 flex items-center gap-3 rounded-3xl p-3.5" data-testid="home-mission">
          <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${TASK_ICONS[primary.kind].cls}`}>
            {React.createElement(TASK_ICONS[primary.kind].Icon, { className: "h-6 w-6", "aria-hidden": true })}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[11px] font-extrabold text-[#C44A20]">مهمة اليوم</span>
            <span className="block text-[15px] font-extrabold leading-snug text-[#1F242B] line-clamp-2 sm:text-base">
              {primary.title}
            </span>
            {(primary.countLabel || primary.subtitle) && (
              <span className="block truncate text-xs font-bold text-[#5C6370]">
                {primary.countLabel || primary.subtitle}
              </span>
            )}
          </span>
          {primary.kind === "words" ? (
            <button
              type="button"
              onClick={openWords}
              data-testid="home-primary"
              className="tactile-btn tactile-btn-primary inline-flex min-h-[48px] shrink-0 cursor-pointer items-center gap-1 rounded-2xl px-4 text-sm font-extrabold"
            >
              {primary.actionLabel}
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : (
            <Link
              href={primary.href}
              data-testid="home-primary"
              className="tactile-btn tactile-btn-primary inline-flex min-h-[48px] shrink-0 items-center gap-1 rounded-2xl px-4 text-sm font-extrabold"
            >
              {primary.started ? "كمّل" : primary.actionLabel}
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </Link>
          )}
        </div>
      ) : (
        <div className="tactile-card mb-3 flex items-center gap-3 rounded-3xl p-3.5" data-testid="home-mission">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#146B5E]/12 text-[#146B5E]">
            <PartyPopper className="h-6 w-6" aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[11px] font-extrabold text-[#146B5E]">مهمة اليوم</span>
            <span className="block text-[15px] font-extrabold leading-snug text-[#1F242B] sm:text-base">
              برافو! مفيش مهام مستنياك
            </span>
          </span>
          <button
            type="button"
            onClick={scrollToSubjects}
            data-testid="home-primary-done"
            className="tactile-btn tactile-btn-teal inline-flex min-h-[48px] shrink-0 cursor-pointer items-center gap-1 rounded-2xl px-4 text-sm font-extrabold"
          >
            موادي
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Four big colorful shortcuts — the app's home grid. */}
      <nav className="mb-4 grid grid-cols-4 gap-2 sm:gap-3" aria-label="اختصارات سريعة" data-testid="home-shortcuts">
        {shortcuts.map((sc) => {
          const Icon = sc.icon;
          return (
            <Link
              key={sc.id}
              href={sc.href}
              onClick={sc.onClick}
              data-testid={`home-shortcut-${sc.id}`}
              className="tactile-card tactile-card-interactive relative flex min-h-[88px] flex-col items-center justify-center gap-1.5 rounded-3xl px-1 py-3 text-center"
            >
              <span className={`flex h-[52px] w-[52px] items-center justify-center rounded-2xl ${sc.cls}`}>
                <Icon className="h-7 w-7" aria-hidden="true" />
              </span>
              <span className="text-[12px] font-extrabold leading-tight text-[#1F242B] sm:text-[13px]">{sc.label}</span>
              <span className="hidden text-[11px] font-bold leading-tight text-[#5C6370] min-[430px]:block">{sc.sub}</span>
              {sc.badge !== undefined && sc.badge > 0 && (
                <span className="absolute end-2 top-2 min-w-[20px] rounded-full bg-[#C44A20] px-1.5 text-center text-[11px] font-extrabold leading-[20px] text-[#FFFDF9]">
                  {sc.badge}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      {/* Subjects on the dashboard itself: short visual cards,
          2 columns on phones / 3–4 on tablets (mobile-app.css). */}
      <section ref={subjectsRef} id="home-subjects" className="mb-2 scroll-mt-[64px] xl:scroll-mt-[80px]" data-testid="home-subjects">
        <h2 className="mb-2 flex items-center gap-2 text-[17px] font-extrabold text-[#1F242B]">
          <LibraryBig className="h-5 w-5 text-[#146B5E]" aria-hidden="true" />
          موادي
        </h2>
        <div className="rafiq-home-subjects">{subjects}</div>
        <StudyToolsCard />
      </section>

      {/* One small segmented control for what is left — no duplicate
          tab bar competing with the bottom navigation. */}
      <div
        ref={tabsRef}
        className="sticky top-[56px] xl:top-[68px] z-30 -mx-[12px] px-[12px] sm:-mx-[20px] sm:px-[20px] xl:-mx-[24px] xl:px-[24px] py-2 bg-[#FAF6EE]/95 backdrop-blur-md scroll-mt-[56px] xl:scroll-mt-[68px]"
      >
        <div className="flex gap-1 rounded-2xl border border-[#E4D9C8] bg-[#F2EADB] p-1" role="tablist" aria-label="أقسام مذاكرتي">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "today"}
            data-testid="home-tab-today"
            onClick={() => selectTab("today")}
            className={`inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl px-2 text-sm font-extrabold transition-colors cursor-pointer ${
              tab === "today" ? "bg-[#1F242B] text-[#FFFDF9] shadow-sm" : "text-[#5C6370] hover:text-[#1F242B]"
            }`}
          >
            <Sun className="h-4 w-4 shrink-0" aria-hidden="true" />
            مهام النهارده
            {corePendingCount > 0 && (
              <span
                className={`flex h-[22px] min-w-[22px] items-center justify-center rounded-full px-1 text-xs font-extrabold ${
                  tab === "today" ? "bg-[#C44A20] text-[#FFFDF9]" : "bg-[#C44A20]/12 text-[#C44A20]"
                }`}
              >
                {corePendingCount}
              </span>
            )}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "progress"}
            data-testid="home-tab-progress"
            onClick={() => selectTab("progress")}
            className={`inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl px-2 text-sm font-extrabold transition-colors cursor-pointer ${
              tab === "progress" ? "bg-[#1F242B] text-[#FFFDF9] shadow-sm" : "text-[#5C6370] hover:text-[#1F242B]"
            }`}
          >
            <TrendingUp className="h-4 w-4 shrink-0" aria-hidden="true" />
            تقدمي
          </button>
        </div>
      </div>

      {tab === "today" && (
        <section className="space-y-3 pb-4" data-testid="home-panel-today" role="tabpanel">
          {chips.length > 0 && (
            <div className="flex flex-wrap gap-2" data-testid="home-quick-chips">
              {chips.map((chip) => (
                <Link
                  key={chip.id}
                  href={chip.href}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[#E4D9C8] bg-[#FAF6EE] px-3.5 py-2 text-xs font-extrabold text-[#1F242B] sm:text-sm"
                >
                  {chip.id === "review" && <BookOpenCheck className="h-4 w-4 text-[#2457A7]" />}
                  {chip.id === "challenge" && <Swords className="h-4 w-4 text-[#9A6B16]" />}
                  {chip.id === "weak-words" && <Sparkles className="h-4 w-4 text-[#C44A20]" />}
                  {chip.label}
                </Link>
              ))}
            </div>
          )}

          {/* Discover: any feature by name (also in the bottom nav). */}
          <Link
            href="/discover"
            data-testid="home-discover-strip"
            className="ds-card ds-card-interactive flex min-h-[56px] items-center gap-3 p-3"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#146B5E]/12 text-[#146B5E]">
              <Compass className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-2 text-sm font-extrabold text-[#1F242B]">
                اكتشف كل الميزات <NewBadge featureId="feature-search" />
              </span>
              <span className="block truncate text-xs font-bold text-[#5C6370]">ابحث عن أي ميزة بالاسم ووصلها على طول</span>
            </span>
            <ChevronLeft className="h-4 w-4 shrink-0 text-[#2457A7]" aria-hidden="true" />
          </Link>

          <Link
            href="/exam-tomorrow"
            data-testid="exam-tomorrow-strip"
            className="tactile-card tactile-card-interactive flex min-h-[56px] items-center gap-3 rounded-3xl p-3"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#7A4FB5]/12 text-[#7A4FB5]">
              <MoonStar className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5 text-sm font-extrabold text-[#1F242B]">
                وضع امتحان الغد <NewBadge featureId="exam-tomorrow" />
              </span>
              <span className="block truncate text-xs font-bold text-[#5C6370]">ليلة الامتحان؟ خطة مركزة من أضعف نقاطك بس</span>
            </span>
            <ChevronLeft className="h-4 w-4 shrink-0 text-[#2457A7]" />
          </Link>
          {plan?.lockActive && (
            <div className="flex items-center gap-2 rounded-3xl border border-[#E38B1F]/45 bg-[#FFF1D6] px-4 py-3 text-sm font-extrabold text-[#8A4B00]">
              <Lock className="h-4 w-4 shrink-0" />
              الألعاب مقفولة لحد ما تخلّص خطة النهارده (فاضل {plan.total - plan.done})
            </div>
          )}

          {review.failed && <RetryCard title="مراجعة اليوم" onRetry={review.retry} />}

          {!coreLoaded ? (
            <div className="space-y-3" data-testid="home-tasks-loading">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-[72px] animate-pulse rounded-3xl bg-[#F2EADB]/70" />
              ))}
            </div>
          ) : (
            <>
              {visible.map(renderTask)}

              {folded.length > 0 && (
                <details className="rafiq-fold group">
                  <summary className="tactile-card flex min-h-[56px] cursor-pointer list-none items-center justify-between gap-3 rounded-3xl p-3.5 font-extrabold text-[#1F242B]">
                    <span className="inline-flex items-center gap-2">
                      <ListChecks className="h-5 w-5 text-[#2457A7]" />
                      باقي مهام النهارده ({folded.length})
                    </span>
                    <span className="text-xs font-bold text-[#2457A7] group-open:hidden">شوفها</span>
                    <span className="hidden text-xs font-bold text-[#2457A7] group-open:inline">اقفل</span>
                  </summary>
                  <div className="mt-3 space-y-3">{folded.map(renderTask)}</div>
                </details>
              )}

              {done.length > 0 && (
                <details className="rafiq-fold group" data-testid="home-done-fold">
                  <summary className="tactile-card flex min-h-[56px] cursor-pointer list-none items-center justify-between gap-3 rounded-3xl p-3.5 font-extrabold text-[#146B5E]">
                    <span className="inline-flex items-center gap-2">
                      <CheckCircle2 className="h-5 w-5" />
                      خلصت النهارده ({done.length})
                    </span>
                    <span className="text-xs font-bold text-[#2457A7] group-open:hidden">شوفها</span>
                    <span className="hidden text-xs font-bold text-[#2457A7] group-open:inline">اقفل</span>
                  </summary>
                  <div className="mt-3 space-y-3">{done.map(renderTask)}</div>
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
              className="tactile-card tactile-card-interactive flex w-full cursor-pointer items-center gap-3 rounded-3xl p-3.5 text-right"
            >
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#146B5E]/12 text-[#146B5E]">
                <MapIcon className="h-5 w-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-extrabold text-[#1F242B]">
                  خريطة المستويات — إنت في المستوى {gamification.level}
                </span>
                <span className="mt-1.5 block h-2 overflow-hidden rounded-full border border-[#E4D9C8] bg-[#F2EADB]">
                  <span
                    className="block h-full rounded-full bg-[#E6A817] transition-all"
                    style={{ width: `${gamification.levelProgress}%` }}
                  />
                </span>
              </span>
              <span className="inline-flex shrink-0 items-center gap-1 text-xs font-extrabold text-[#2457A7]">
                تقدمي <ChevronLeft className="h-4 w-4" />
              </span>
            </button>
          )}

          {/* School world full entry (incl. game version switch) folds
              here; the «العب» shortcut above enters it directly. */}
          <details className="rafiq-fold group" data-testid="home-school-world-fold">
            <summary className="tactile-card flex min-h-[56px] cursor-pointer list-none items-center justify-between gap-3 rounded-3xl p-3.5 font-extrabold text-[#1F242B]">
              <span className="inline-flex items-center gap-2">
                <Gamepad2 className="h-5 w-5 text-[#146B5E]" aria-hidden="true" />
                عالم المدرسة وخيارات اللعب
              </span>
              <span className="text-xs font-bold text-[#2457A7] group-open:hidden">شوفها</span>
              <span className="hidden text-xs font-bold text-[#2457A7] group-open:inline">اقفل</span>
            </summary>
            <div className="mt-3">
              <SchoolWorldEntryCard />
            </div>
          </details>

          {/* Secondary cards (long explainers, week result, …) fold
              behind one tap on phone/tablet; open by default on xl+. */}
          <details
            className="rafiq-fold group"
            data-testid="home-simple-more"
            open={moreOpen}
            onToggle={(e) => setMoreOpenOverride(e.currentTarget.open)}
          >
            <summary className="ds-card flex min-h-[56px] cursor-pointer list-none items-center justify-between gap-3 p-3.5 font-extrabold text-[#1F242B]">
              <span className="inline-flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-[#146B5E]" aria-hidden="true" />
                ألعاب وميزات أكتر
                {kidsMode && <NewBadge featureId="simple-mode" />}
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
        </section>
      )}

      {tab === "progress" && (
        <section className="pb-4" data-testid="home-panel-progress" role="tabpanel">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-lg font-extrabold text-[#1F242B]">
              <TrendingUp className="h-5 w-5 text-[#146B5E]" />
              تقدمي
            </h2>
            <Link href="/levels" className="inline-flex min-h-[44px] items-center gap-1 text-xs font-bold text-[#2457A7] hover:underline sm:text-sm">
              صفحة المستويات <ChevronLeft className="h-4 w-4" />
            </Link>
          </div>
          <Link
            href="/levels#student-settings"
            data-testid="student-settings-link-progress"
            className="tactile-card tactile-card-interactive mb-3 flex min-h-[64px] items-center gap-3 rounded-3xl p-3.5 text-right"
          >
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#7A4FB5]/12 text-[#7A4FB5]">
              <Palette className="h-6 w-6" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="font-extrabold text-[#1F242B]">إعداداتي ومظهر رفيق</span>
              <span className="mt-0.5 block truncate text-[13px] font-bold text-[#5C6370]">
                الثيم: ريترو أو كرتوني أو أنمي، والصوت وشكل التطبيق
              </span>
            </span>
            <ChevronLeft className="h-5 w-5 shrink-0 text-[#7A4FB5]" aria-hidden="true" />
          </Link>

          {/* Controls that left the phone/tablet header live here. */}
          <div className="tactile-card mb-3 rounded-3xl p-3.5" data-testid="home-quick-settings">
            <h3 className="mb-2.5 flex items-center gap-2 text-sm font-extrabold text-[#1F242B]">
              <Settings className="h-4 w-4 text-[#7A4FB5]" aria-hidden="true" />
              إعدادات سريعة
            </h3>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <button
                type="button"
                onClick={toggleTheme}
                aria-pressed={theme === "dark"}
                data-testid="home-setting-theme"
                className="inline-flex min-h-[48px] cursor-pointer items-center gap-2 rounded-2xl border border-[#E4D9C8] bg-[#FAF6EE] px-3 text-[13px] font-extrabold text-[#1F242B]"
              >
                {theme === "dark" ? <Sun className="h-4 w-4 shrink-0" aria-hidden="true" /> : <Moon className="h-4 w-4 shrink-0" aria-hidden="true" />}
                {theme === "dark" ? "الوضع النهاري" : "الوضع الليلي"}
              </button>
              <button
                type="button"
                onClick={cycleFontScale}
                data-testid="home-setting-font"
                className="inline-flex min-h-[48px] cursor-pointer items-center gap-2 rounded-2xl border border-[#E4D9C8] bg-[#FAF6EE] px-3 text-[13px] font-extrabold text-[#1F242B]"
              >
                <Type className="h-4 w-4 shrink-0" aria-hidden="true" />
                حجم الخط: {fontScale === "normal" ? "عادي" : fontScale === "large" ? "أكبر" : "كبير جداً"}
              </button>
              <button
                type="button"
                onClick={toggleKidsMode}
                aria-pressed={kidsMode}
                data-testid="home-setting-kids"
                className="inline-flex min-h-[48px] cursor-pointer items-center gap-2 rounded-2xl border border-[#E4D9C8] bg-[#FAF6EE] px-3 text-[13px] font-extrabold text-[#1F242B]"
              >
                <Baby className="h-4 w-4 shrink-0" aria-hidden="true" />
                وضع الصغيرين: {kidsMode ? "شغّال" : "مقفول"}
              </button>
              <button
                type="button"
                onClick={toggleMute}
                aria-pressed={soundMuted}
                data-testid="home-setting-sound"
                className="inline-flex min-h-[48px] cursor-pointer items-center gap-2 rounded-2xl border border-[#E4D9C8] bg-[#FAF6EE] px-3 text-[13px] font-extrabold text-[#1F242B]"
              >
                {soundMuted ? <VolumeX className="h-4 w-4 shrink-0" aria-hidden="true" /> : <Volume2 className="h-4 w-4 shrink-0" aria-hidden="true" />}
                الصوت: {soundMuted ? "مكتوم" : "شغّال"}
              </button>
              <Link
                href="/parent"
                data-testid="home-setting-parent"
                className="inline-flex min-h-[48px] items-center gap-2 rounded-2xl border border-[#E4D9C8] bg-[#FAF6EE] px-3 text-[13px] font-extrabold text-[#1F242B]"
              >
                <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                لأولياء الأمور
              </Link>
              {(studentAuthenticated || authenticated) && (
                <button
                  type="button"
                  onClick={() => void (authenticated ? parentLogout() : studentLogout())}
                  data-testid="home-setting-logout"
                  className="inline-flex min-h-[48px] cursor-pointer items-center gap-2 rounded-2xl border border-[#E4D9C8] bg-[#FAF6EE] px-3 text-[13px] font-extrabold text-[#C93B3B]"
                >
                  <LogOut className="h-4 w-4 shrink-0 rtl:-scale-x-100" aria-hidden="true" />
                  {authenticated ? "خروج ولي الأمر" : "تسجيل الخروج"}
                </button>
              )}
            </div>
          </div>

          <Link
            href="/my-history"
            data-testid="my-history-link-progress"
            className="tactile-card tactile-card-interactive mb-3 flex min-h-[64px] items-center gap-3 rounded-3xl p-3.5 text-right"
          >
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#2457A7]/12 text-[#2457A7]">
              <ScrollText className="h-6 w-6" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-2 font-extrabold text-[#1F242B]">
                سجلي 📜 <NewBadge featureId="student-history" />
              </span>
              <span className="mt-0.5 block truncate text-[13px] font-bold text-[#5C6370]">
                امتحاناتك وتحدياتك ودرجاتك ونقطك
              </span>
            </span>
            <ChevronLeft className="h-5 w-5 shrink-0 text-[#2457A7]" aria-hidden="true" />
          </Link>
          {teacherClassesEnabled && (
            <Link
              href="/my-class"
              data-testid="my-class-link-progress"
              className="tactile-card tactile-card-interactive mb-3 flex min-h-[64px] items-center gap-3 rounded-3xl p-3.5 text-right"
            >
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#146B5E]/12 text-[#146B5E]">
                <GraduationCap className="h-6 w-6" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2 font-extrabold text-[#1F242B]">
                  فصلي 🏫 <NewBadge featureId="my-class" />
                </span>
                <span className="mt-0.5 block truncate text-[13px] font-bold text-[#5C6370]">
                  كويزات الفصل ولوحة الشرف وترتيبك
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
