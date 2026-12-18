"use client";

import { PlanBanner, PlanLockGate } from "./StudyPlanCard";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BookX,
  Check,
  ChevronDown,
  ClipboardList,
  Compass,
  Flame,
  Gamepad2,
  Home,
  Library,
  Lock,
  LogOut,
  Map,
  NotebookPen,
  ScrollText,
  ShieldCheck,
  Sparkles,
  Star,
  Timer,
  UserPlus,
  Volume2,
  VolumeX,
  Wrench,
  Zap,
  Baby,
  CalendarCheck,
  ClipboardCheck,
  Moon,
  Settings,
  Sun,
  TrendingUp,
  Type,
  Users,
} from "lucide-react";
import { isKgGrade } from "@/lib/grades";
import { featureForPathname } from "@/lib/feature-catalog";
import { markFeatureSeen } from "@/lib/new-features";
import { useApp } from "./AppProvider";
import { BackButton } from "./BackButton";
import { RafiqBrandMark } from "./RafiqBrandMark";
import { ChildAvatarBadge } from "./ChildAvatarBadge";
import { PullToRefresh } from "./PullToRefresh";
import "@/app/mobile-app.css";
import "@/app/app-shell.css";

/**
 * Header sizing note: every size in the top bar (and the shared
 * header/main container) is a fixed px arbitrary value, never rem.
 * «وضع الصغيرين» raises the root font-size to 19px, which used to
 * inflate all rem-based header sizes ~19% and push the bar off
 * laptop screens (1366px). Fixed px keeps the bar identical in
 * both display modes while the page content still scales.
 * Container: max-w-[1200px] (2xl:max-w-[1488px] once every nav
 * item is inline), same px padding on header inner and <main>,
 * so bar edges and card edges stay on one line in both modes.
 */

// Main nav: exactly five fixed items at every width (UI review
// 2026-12-10) — no horizontal scrolling, no crowded «المزيد» menu.
// Everything else (quizzes, weak words, lectures, parent sections…)
// is reachable by name from «اكتشف» (/discover) and from home cards;
// the parent entry is the lock/shield button in the header actions.
const DISCOVER_ACTIVE_PREFIXES = [
  "/discover", "/quizzes", "/weak-words", "/lectures", "/challenges",
  "/store", "/stories", "/mistakes", "/saturday-test", "/focus-review",
  "/exam", "/adventure", "/duel", "/season", "/journey", "/honor",
  "/certificates", "/levels", "/schedule", "/assistant", "/pronunciation",
  "/math-steps", "/dictation", "/arabic-reading", "/daily-math",
  "/bedtime", "/finals-revision", "/midyear-break", "/treasure-map",
  "/word-sprint", "/word-stories", "/virtual-lab", "/smart-bank",
  "/mini-tutor", "/voice-buddy", "/family-live", "/times-tables",
  "/focus-timer", "/challenge-plus", "/report", "/my-history", "/kg", "/games",
];

export function AppShell({
  children,
  variant = "kid",
}: {
  children: React.ReactNode;
  /** "parent" = separate parent shell: no kid nav, stars or sound toggle. */
  variant?: "kid" | "parent";
}) {
  const isParentShell = variant === "parent";
  const pathname = usePathname();
  const router = useRouter();
  const {
    stats,
    authenticated,
    studentAuthenticated,
    studentLogout,
    parentLogout,
    soundMuted,
    toggleMute,
    kidsMode,
    toggleKidsMode,
    theme,
    fontScale,
    toggleTheme,
    cycleFontScale,
    childrenList,
    activeChild,
    selectChild,
    isTeacher,
  } = useApp();
  const [switcherOpen, setSwitcherOpen] = useState(false);
  // Quizzes from a parent: a nav item (with a badge) shows up only for a signed-in child who has some.
  const [quizCounts, setQuizCounts] = useState<{ pending: number; any: boolean }>({ pending: 0, any: false });
  useEffect(() => {
    if (isParentShell || authenticated || !studentAuthenticated) return;
    let active = true;
    fetch("/api/quizzes/mine", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (active && j) setQuizCounts({ pending: Number(j.pendingCount || 0), any: (j.pending?.length || 0) + (j.done?.length || 0) > 0 });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isParentShell, authenticated, studentAuthenticated, activeChild?.id, pathname]);

  // Opening a feature once retires its «جديد» badge for this child.
  useEffect(() => {
    const feature = featureForPathname(pathname);
    if (feature) markFeatureSeen(activeChild?.id, feature.newId || feature.id);
  }, [pathname, activeChild?.id]);

  const allNavItems = [
    { href: "/", label: "مذاكرتي", icon: Home, active: pathname === "/" || pathname.startsWith("/folder") },
    {
      href: "/homework",
      label: "حل الواجب",
      icon: NotebookPen,
      active: pathname.startsWith("/homework"),
    },
    {
      href: "/daily-review",
      label: "مراجعة اليوم",
      icon: CalendarCheck,
      active: pathname.startsWith("/review") || pathname.startsWith("/daily-review"),
    },
    {
      href: "/discover",
      label: "اكتشف",
      icon: Compass,
      // Pending parent quizzes surface here: they live inside «اكتشف».
      badge: quizCounts.pending > 0 ? quizCounts.pending : undefined,
      active: DISCOVER_ACTIVE_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`) || pathname.startsWith(p)),
    },
    {
      href: "/library",
      label: "المكتبة",
      icon: Library,
      active: pathname.startsWith("/library"),
    },
  ];

  // Kid nav: parent tab only for a signed-in parent; kids get a small lock icon instead.
  const isKgStudent = Boolean(
    !isParentShell && !authenticated && studentAuthenticated && isKgGrade(activeChild?.grade_level)
  );
  const kgNavItems = [
    { href: "/", label: "الرئيسية", icon: Home, active: pathname === "/" },
    {
      href: "/kg",
      label: "عالم الألعاب",
      icon: Sparkles,
      active: pathname === "/kg" || (pathname.startsWith("/kg/") && !pathname.startsWith("/kg/write")),
    },
    {
      href: "/kg/write",
      label: "سبورة الكتابة",
      icon: NotebookPen,
      active: pathname.startsWith("/kg/write"),
    },
    ...(quizCounts.any
      ? [
          {
            href: "/quizzes",
            label: "اختبارات",
            icon: ClipboardCheck,
            badge: quizCounts.pending > 0 ? quizCounts.pending : undefined,
            active: pathname.startsWith("/quizzes"),
          },
        ]
      : []),
  ];
  const navItems = isKgStudent ? kgNavItems : allNavItems;

  // Tablet/desktop app shell (approved prototype, generalized
  // 2026-12-18): side navigation replaces the website header and the
  // bottom nav from 768px up — an icon rail on tablets, a full
  // labelled sidebar on laptops. «تقدمي» and «إعداداتي» join the five
  // fixed items there; phones keep the current bottom-nav design.
  const sideNavItems = [
    ...navItems,
    {
      href: "/levels",
      label: "تقدمي",
      icon: TrendingUp,
      active: pathname.startsWith("/levels"),
    },
    {
      href: "/levels#student-settings",
      label: "إعداداتي",
      icon: Settings,
      active: false,
    },
  ];

  // «أدوات المذاكرة» group in the side navigation (tablet/desktop
  // only, added at Abu Hazem's request 2026-12-18): the core study
  // tools one tap away instead of buried in «اكتشف». Collapsible;
  // starts open on wide screens, closed on the icon rail. KG
  // students do not get it (their world is the KG home).
  const studyToolItems = [
    { href: "/daily-review", label: "مراجعة اليوم", icon: CalendarCheck, active: pathname.startsWith("/daily-review") || pathname.startsWith("/review") },
    { href: "/mistakes", label: "بنك الأخطاء", icon: BookX, active: pathname.startsWith("/mistakes") },
    { href: "/exam-plan", label: "خطة المذاكرة", icon: ClipboardList, active: pathname.startsWith("/exam-plan") },
    { href: "/focus-timer", label: "مؤقت التركيز", icon: Timer, active: pathname.startsWith("/focus-timer") },
    { href: "/challenges", label: "تحدي اليوم", icon: Zap, active: pathname.startsWith("/challenges") },
    { href: "/my-history", label: "سجلي", icon: ScrollText, active: pathname.startsWith("/my-history") },
    { href: "/school-world", label: "عالم المدرسة", icon: Map, active: pathname.startsWith("/school-world") },
    { href: "/game3d-golden/", label: "اللعبة 3D", icon: Gamepad2, active: false, external: true },
  ];
  const [toolsOpen, setToolsOpen] = useState<boolean>(
    () => typeof window !== "undefined" && window.matchMedia("(min-width: 1280px)").matches
  );
  // On the rail the tools are a flyout: close it after navigating.
  useEffect(() => {
    if (typeof window !== "undefined" && window.matchMedia("(max-width: 1279px)").matches) {
      setToolsOpen(false);
    }
  }, [pathname]);

  // Question/exam screens run full-screen with no shell chrome at any
  // width: the play modes, the exam runner and the exam simulator.
  const isFullscreenScreen = ["/play/", "/exam/", "/exam-simulator"].some(
    (p) => pathname === p.slice(0, -1) || pathname.startsWith(p)
  );

  const handlePickChild = async (childId: string) => {
    setSwitcherOpen(false);
    await selectChild(childId);
    if (pathname.startsWith("/folder") || pathname.startsWith("/play")) {
      router.push("/");
    }
  };

  const navLinkClass = (active: boolean) =>
    `flex items-center gap-[4px] px-[7px] py-[6px] min-h-[42px] rounded-[12px] text-[14px] font-semibold whitespace-nowrap transition-all ${
      active
        ? "bg-[#FFFDF9] text-[#1F242B] shadow-sm border border-[#E4D9C8]"
        : "text-[#5C6370] hover:text-[#1F242B] border border-transparent"
    }`;

  const navBadge = (badge: number | undefined) =>
    badge !== undefined ? (
      <span className="min-w-[18px] px-[5px] py-[2px] text-center text-[11px] leading-[14px] font-bold rounded-full bg-[#C44A20] text-[#FFFDF9]">
        {badge}
      </span>
    ) : null;

  return (
    <div className={`rafiq-shell min-h-dvh flex flex-col ${isParentShell ? "pb-[32px]" : `pb-[104px] xl:pb-[32px] rafiq-shell-app${isFullscreenScreen ? " rafiq-shell-full" : ""}`}`}>
      {/* Top Desktop/Tablet Navigation */}
      <header
        className={`rafiq-topbar sticky top-0 z-40 backdrop-blur-md border-b ${
          isParentShell ? "bg-[#1F242B] border-[#1F242B]" : "bg-[#FAF6EE]/92 border-[#E4D9C8]"
        }`}
      >
        <div className={`rafiq-topbar-inner max-w-[1200px] 2xl:max-w-[1488px] mx-auto px-[12px] sm:px-[24px] flex items-center justify-between gap-[8px] ${isParentShell ? "h-[68px]" : "h-[56px] xl:h-[68px]"}`}>
          {/* Brand: name always, tagline only where there is room. */}
          <Link href="/" className={`${!isParentShell && studentAuthenticated && !authenticated ? "hidden xl:flex" : "flex"} items-center gap-[10px] group shrink-0 min-h-[44px] min-w-[44px]`}>
            <RafiqBrandMark
              size="sm"
              alt="رفيق المذاكرة"
              className="group-hover:scale-105 transition-transform"
            />
            <div className={`leading-tight ${isParentShell ? "hidden sm:block" : "hidden xl:block"}`}>
              <div className={`font-bold text-[18px] leading-[22px] tracking-tight whitespace-nowrap ${isParentShell ? "text-[#FFFDF9]" : "text-[#1F242B]"}`}>
                {isParentShell ? (isTeacher ? "رفيق | المدرس" : "رفيق | ولي الأمر") : "رفيق"}
              </div>
              <div className={`text-[11px] leading-[14px] whitespace-nowrap ${isParentShell ? "text-[#E4D9C8]" : "text-[#5C6370] hidden 2xl:block"}`}>
                {isParentShell ? (isTeacher ? "فصلك وطلابك وكويزات الفصل" : "منطقة الأهل للإدارة والمتابعة") : "رفيقك في المذاكرة"}
              </div>
            </div>
          </Link>

          {/* Desktop Links: the same five fixed items as mobile. */}
          <nav className={`${isParentShell ? "hidden" : "hidden xl:flex"} items-center gap-[4px] bg-[#F2EADB] p-[4px] rounded-[16px] border border-[#E4D9C8]`} aria-label="التنقل الرئيسي">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <Link key={item.href} href={item.href} className={navLinkClass(item.active)} aria-current={item.active ? "page" : undefined}>
                  <Icon className="w-[16px] h-[16px] shrink-0" />
                  <span>{item.label}</span>
                  {navBadge("badge" in item ? item.badge : undefined)}
                </Link>
              );
            })}
          </nav>

          {/* Active Child Badge / Switcher + Counters + Sound Toggle */}
          <div className="flex items-center gap-[5px] shrink-0">
            {!isParentShell && !authenticated && studentAuthenticated && activeChild && (
              <div className="flex items-center gap-[5px]">
                <Link
                  href="/levels#student-settings"
                  title="إعداداتي ومظهر رفيق"
                  aria-label="إعداداتي ومظهر رفيق"
                  data-testid="student-settings-link-header"
                  className="flex items-center gap-[6px] px-[8px] min-h-[44px] rounded-[12px] bg-[#FFFDF9] border border-[#E4D9C8] hover:border-[#7A4FB5] text-[13px] sm:text-[14px] font-bold text-[#1F242B]"
                >
                  <ChildAvatarBadge avatar={activeChild.avatar} size="sm" />
                  <span className="max-w-[110px] min-[480px]:max-w-[150px] sm:max-w-[180px] xl:max-w-[128px] 2xl:max-w-[160px] truncate">{activeChild.name}</span>
                  <span className="xl:hidden inline-flex items-center gap-[3px] text-[12px] font-extrabold text-[#5C6370]" title="مجموع النجوم">
                    <Star className="w-[14px] h-[14px] shrink-0 text-[#E6A817] fill-[#E6A817]" aria-hidden="true" />
                    {stats.totalStars}
                  </span>
                  <Settings className="w-[16px] h-[16px] shrink-0 text-[#7A4FB5]" aria-hidden="true" />
                </Link>
                <button
                  type="button"
                  onClick={studentLogout}
                  title="تسجيل الخروج"
                  aria-label="تسجيل الخروج"
                  className="hidden xl:flex items-center justify-center w-[42px] h-[42px] shrink-0 rounded-[12px] bg-[#FFFDF9] border border-[#E4D9C8] hover:border-[#C93B3B] text-[#C93B3B] transition-colors cursor-pointer"
                >
                  <LogOut className="w-[16px] h-[16px] rtl:-scale-x-100" />
                </button>
              </div>
            )}

            {authenticated && (
              <div className="flex items-center gap-[5px]">
                {activeChild && (
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setSwitcherOpen((v) => !v)}
                      onKeyDown={(e) => {
                        if (e.key === "Escape") setSwitcherOpen(false);
                      }}
                      aria-expanded={switcherOpen}
                      aria-haspopup="listbox"
                      aria-controls="child-switcher-menu"
                      className="flex items-center gap-[6px] px-[8px] min-h-[44px] rounded-[12px] bg-[#FFFDF9] border border-[#E4D9C8] hover:border-[#2457A7] text-[13px] sm:text-[14px] font-bold text-[#1F242B] cursor-pointer"
                      title={activeChild.name}
                    >
                      <ChildAvatarBadge avatar={activeChild.avatar} size="sm" />
                      <span className="hidden min-[480px]:block max-w-[88px] sm:max-w-[128px] 2xl:max-w-[160px] truncate">{activeChild.name}</span>
                      <ChevronDown className="w-[14px] h-[14px] shrink-0 text-[#5C6370]" />
                    </button>

                    {switcherOpen && (
                      <>
                        <div
                          className="fixed inset-0 z-40"
                          onClick={() => setSwitcherOpen(false)}
                        />
                        <div
                          id="child-switcher-menu"
                          role="listbox"
                          aria-label="اختر ملف الطفل"
                          onKeyDown={(e) => {
                            if (e.key === "Escape") setSwitcherOpen(false);
                          }}
                          className="absolute left-0 mt-[8px] w-[240px] rounded-[16px] bg-[#FFFDF9] border border-[#E4D9C8] shadow-xl p-[8px] z-50 space-y-[4px]"
                        >
                          <div className="px-[10px] py-[4px] text-[11px] font-bold text-[#5C6370]">
                            اختر ملف الطفل:
                          </div>
                          {childrenList.map((ch) => {
                            const isCurrent = ch.id === activeChild.id;
                            return (
                              <button
                                key={ch.id}
                                type="button"
                                role="option"
                                aria-selected={isCurrent}
                                onClick={() => handlePickChild(ch.id)}
                                className={`w-full px-[10px] py-[8px] min-h-[42px] rounded-[12px] flex items-center justify-between gap-[8px] text-right transition-colors cursor-pointer ${
                                  isCurrent
                                    ? "bg-[#F2EADB] text-[#1F242B] font-extrabold"
                                    : "hover:bg-[#FAF6EE] text-[#1F242B] font-semibold"
                                }`}
                              >
                                <div className="flex items-center gap-[8px] min-w-0">
                                  <ChildAvatarBadge avatar={ch.avatar} size="md" />
                                  <div className="min-w-0">
                                    <div className="text-[13px] font-bold truncate">{ch.name}</div>
                                    {ch.grade_level && (
                                      <div className="text-[11px] text-[#5C6370] truncate">
                                        {ch.grade_level}
                                      </div>
                                    )}
                                  </div>
                                </div>
                                {isCurrent && <Check className="w-[16px] h-[16px] text-[#146B5E] shrink-0" />}
                              </button>
                            );
                          })}
                          <div className="pt-[4px] border-t border-[#E4D9C8]">
                            <Link
                              href="/parent?tab=children"
                              onClick={() => setSwitcherOpen(false)}
                              className="w-full px-[10px] min-h-[42px] rounded-[12px] text-[13px] font-bold text-[#2457A7] hover:bg-[#2457A7]/8 flex items-center gap-[6px]"
                            >
                              <UserPlus className="w-[14px] h-[14px]" />
                              <span>إضافة أو إدارة الأطفال</span>
                            </Link>
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  onClick={parentLogout}
                  title={isTeacher ? "تسجيل الخروج" : "خروج ولي الأمر للتحويل لشاشة دخول الطالب"}
                  aria-label={isTeacher ? "تسجيل الخروج" : "خروج ولي الأمر"}
                  className={
                    isParentShell
                      ? "flex items-center justify-center gap-[6px] px-[12px] min-h-[42px] shrink-0 rounded-[12px] bg-[#FFFDF9] border border-[#E4D9C8] hover:border-[#C93B3B] text-[13px] font-bold text-[#C93B3B] transition-colors cursor-pointer"
                      : "hidden xl:flex items-center justify-center w-[42px] h-[42px] shrink-0 rounded-[12px] bg-[#FFFDF9] border border-[#E4D9C8] hover:border-[#C93B3B] text-[#C93B3B] transition-colors cursor-pointer"
                  }
                >
                  <LogOut className="w-[16px] h-[16px] rtl:-scale-x-100" />
                  {isParentShell && <span className="hidden sm:inline whitespace-nowrap">{isTeacher ? "خروج" : "خروج ولي الأمر"}</span>}
                </button>
              </div>
            )}

            {!isParentShell && (
            <>
            {/* Streak is secondary: only from 2xl, where there is room. */}
            <div
              title="أيام الاستمرار المتتالية"
              className="hidden 2xl:flex items-center gap-[6px] px-[8px] min-h-[42px] rounded-[12px] bg-[#FFFDF9] border border-[#E4D9C8] text-[14px] font-bold text-[#1F242B]"
            >
              <Flame className="w-[16px] h-[16px] text-[#C44A20]" />
              <span>{stats.streakDays}</span>
            </div>

            <div
              title="مجموع النجوم"
              className="hidden xl:flex items-center gap-[5px] px-[8px] min-h-[42px] rounded-[12px] bg-[#FFFDF9] border border-[#E4D9C8] text-[14px] font-bold text-[#1F242B]"
            >
              <Star className="w-[16px] h-[16px] shrink-0 text-[#E6A817] fill-[#E6A817]" />
              <span>{stats.totalStars}</span>
            </div>

            <button
              type="button"
              onClick={toggleKidsMode}
              title={kidsMode ? "وضع الصغيرين شغّال — دوس للخط الأصغر" : "تشغيل وضع الصغيرين (خط وأزرار أكبر)"}
              aria-pressed={kidsMode}
              aria-label="وضع الصغيرين"
              className={`hidden xl:flex w-[42px] h-[42px] shrink-0 rounded-[12px] border items-center justify-center transition-colors cursor-pointer ${
                kidsMode
                  ? "bg-[#146B5E]/12 border-[#146B5E]/40 text-[#146B5E]"
                  : "bg-[#FFFDF9] border-[#E4D9C8] text-[#5C6370] hover:text-[#1F242B]"
              }`}
            >
              <Baby className="w-[16px] h-[16px]" />
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              title={theme === "dark" ? "الوضع النهاري" : "الوضع الليلي"}
              aria-pressed={theme === "dark"}
              aria-label="الوضع الليلي"
              data-testid="theme-toggle"
              className={`hidden xl:flex w-[42px] h-[42px] shrink-0 rounded-[12px] border items-center justify-center transition-colors cursor-pointer ${
                theme === "dark"
                  ? "bg-[#146B5E]/12 border-[#146B5E]/40 text-[#146B5E]"
                  : "bg-[#FFFDF9] border-[#E4D9C8] text-[#5C6370] hover:text-[#1F242B]"
              }`}
            >
              {theme === "dark" ? <Sun className="w-[16px] h-[16px]" /> : <Moon className="w-[16px] h-[16px]" />}
            </button>

            <button
              type="button"
              onClick={cycleFontScale}
              title={`حجم الخط: ${fontScale === "normal" ? "عادي" : fontScale === "large" ? "أكبر" : "كبير جداً"} — دوس للتغيير`}
              aria-label="حجم الخط"
              data-testid="font-scale-toggle"
              className={`hidden xl:flex w-[42px] h-[42px] shrink-0 rounded-[12px] border items-center justify-center transition-colors cursor-pointer ${
                fontScale !== "normal"
                  ? "bg-[#146B5E]/12 border-[#146B5E]/40 text-[#146B5E]"
                  : "bg-[#FFFDF9] border-[#E4D9C8] text-[#5C6370] hover:text-[#1F242B]"
              }`}
            >
              <Type className={fontScale === "xlarge" ? "w-[20px] h-[20px]" : fontScale === "large" ? "w-[18px] h-[18px]" : "w-[16px] h-[16px]"} />
            </button>

            <button
              type="button"
              onClick={toggleMute}
              title={soundMuted ? "تشغيل المؤثرات الصوتية" : "كتم المؤثرات الصوتية"}
              className="hidden xl:flex w-[42px] h-[42px] shrink-0 rounded-[12px] bg-[#FFFDF9] border border-[#E4D9C8] items-center justify-center text-[#5C6370] hover:text-[#1F242B] transition-colors cursor-pointer"
              aria-label={soundMuted ? "تشغيل الصوت" : "كتم الصوت"}
            >
              {soundMuted ? <VolumeX className="w-[16px] h-[16px]" /> : <Volume2 className="w-[16px] h-[16px]" />}
            </button>

            {/* Parent entry: header actions on xl+; on phone/tablet it
                lives in «تقدمي» settings so the bar stays clean. */}
            <Link
              href="/parent"
              title="لأولياء الأمور"
              aria-label="لأولياء الأمور"
              className={`${authenticated || studentAuthenticated ? "hidden xl:flex" : "flex"} w-[44px] h-[44px] xl:w-[42px] xl:h-[42px] shrink-0 rounded-[12px] bg-[#F2EADB] border border-[#E4D9C8] items-center justify-center text-[#5C6370] hover:text-[#1F242B] transition-colors`}
            >
              {authenticated ? <ShieldCheck className="w-[16px] h-[16px]" /> : <Lock className="w-[16px] h-[16px]" />}
            </Link>
            </>
            )}

            {isParentShell && !authenticated && (
              <Link
                href="/login"
                className="inline-flex items-center gap-[6px] px-[14px] min-h-[42px] rounded-[12px] bg-[#FFFDF9] text-[#1F242B] text-[13px] sm:text-[14px] font-extrabold whitespace-nowrap"
              >
                <Home className="w-[16px] h-[16px]" />
                <span>دخول الطالب</span>
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Tablet/desktop side navigation (kid shell only): rail from
          768px, full sidebar from 1280px — styled in app-shell.css,
          which also hides the header and bottom nav at those widths. */}
      {!isParentShell && (
        <aside className="rafiq-sidenav" aria-label="التنقل الجانبي">
          <Link href="/" className="rafiq-sidenav-brand" aria-label="رفيق — الرئيسية">
            <RafiqBrandMark size="sm" alt="رفيق المذاكرة" />
            <span className="rafiq-sidenav-brand-text">
              <span className="rafiq-sidenav-brand-name">رفيق</span>
              <span className="rafiq-sidenav-brand-tag">رفيقك في المذاكرة</span>
            </span>
          </Link>
          <nav className="rafiq-sidenav-nav" aria-label="التنقل الرئيسي">
            {sideNavItems.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className="rafiq-sidenav-item"
                  data-active={item.active ? "true" : undefined}
                  aria-current={item.active ? "page" : undefined}
                >
                  <Icon className="rafiq-sidenav-icon" aria-hidden="true" />
                  <span className="rafiq-sidenav-label">{item.label}</span>
                  {"badge" in item && item.badge !== undefined && (
                    <span className="rafiq-sidenav-badge">{item.badge}</span>
                  )}
                </Link>
              );
            })}
          </nav>
          {!isKgStudent && (
            <div className="rafiq-sidenav-tools">
              <button
                type="button"
                className="rafiq-sidenav-tools-toggle"
                data-open={toolsOpen ? "true" : undefined}
                aria-expanded={toolsOpen}
                aria-controls="rafiq-sidenav-tools-list"
                onClick={() => setToolsOpen((v) => !v)}
              >
                <Wrench className="rafiq-sidenav-icon" aria-hidden="true" />
                <span className="rafiq-sidenav-tools-label">أدوات المذاكرة</span>
                <ChevronDown className="rafiq-sidenav-tools-chevron" aria-hidden="true" />
              </button>
              {toolsOpen && (
                <div className="rafiq-sidenav-tools-list" id="rafiq-sidenav-tools-list">
                  {studyToolItems.map((item) => {
                    const Icon = item.icon;
                    const cls = "rafiq-sidenav-item";
                    const inner = (
                      <>
                        <Icon className="rafiq-sidenav-icon" aria-hidden="true" />
                        <span className="rafiq-sidenav-label">{item.label}</span>
                      </>
                    );
                    return "external" in item && item.external ? (
                      <a key={item.href} href={item.href} className={cls}>
                        {inner}
                      </a>
                    ) : (
                      <Link
                        key={item.href}
                        href={item.href}
                        className={cls}
                        data-active={item.active ? "true" : undefined}
                        aria-current={item.active ? "page" : undefined}
                      >
                        {inner}
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          )}
          <div className="rafiq-sidenav-footer">
            {!authenticated && studentAuthenticated && activeChild && (
              <>
                <Link
                  href="/levels#student-settings"
                  className="rafiq-sidenav-child"
                  title="إعداداتي ومظهر رفيق"
                  data-testid="student-settings-link-sidenav"
                >
                  <ChildAvatarBadge avatar={activeChild.avatar} size="sm" />
                  <span className="rafiq-sidenav-child-meta">
                    <span className="rafiq-sidenav-child-name">{activeChild.name}</span>
                    <span className="rafiq-sidenav-child-stars">
                      <Star className="w-[13px] h-[13px] text-[#E6A817] fill-[#E6A817]" aria-hidden="true" />
                      {stats.totalStars}
                    </span>
                  </span>
                </Link>
                <div className="rafiq-sidenav-actions">
                  <button
                    type="button"
                    onClick={toggleTheme}
                    title={theme === "dark" ? "الوضع النهاري" : "الوضع الليلي"}
                    aria-label="الوضع الليلي"
                    className="rafiq-sidenav-iconbtn"
                  >
                    {theme === "dark" ? <Sun className="w-[18px] h-[18px]" /> : <Moon className="w-[18px] h-[18px]" />}
                  </button>
                  <button
                    type="button"
                    onClick={toggleMute}
                    title={soundMuted ? "تشغيل المؤثرات الصوتية" : "كتم المؤثرات الصوتية"}
                    aria-label={soundMuted ? "تشغيل الصوت" : "كتم الصوت"}
                    className="rafiq-sidenav-iconbtn"
                  >
                    {soundMuted ? <VolumeX className="w-[18px] h-[18px]" /> : <Volume2 className="w-[18px] h-[18px]" />}
                  </button>
                  <button
                    type="button"
                    onClick={studentLogout}
                    title="تسجيل الخروج"
                    aria-label="تسجيل الخروج"
                    className="rafiq-sidenav-iconbtn rafiq-sidenav-iconbtn-danger"
                  >
                    <LogOut className="w-[18px] h-[18px] rtl:-scale-x-100" />
                  </button>
                </div>
              </>
            )}
            {authenticated && (
              <>
                <Link href="/parent?tab=children" className="rafiq-sidenav-item">
                  <Users className="rafiq-sidenav-icon" aria-hidden="true" />
                  <span className="rafiq-sidenav-label">تبديل الطفل</span>
                </Link>
                <div className="rafiq-sidenav-actions">
                  <button
                    type="button"
                    onClick={parentLogout}
                    title="تسجيل الخروج"
                    aria-label="تسجيل الخروج"
                    className="rafiq-sidenav-iconbtn rafiq-sidenav-iconbtn-danger"
                  >
                    <LogOut className="w-[18px] h-[18px] rtl:-scale-x-100" />
                  </button>
                </div>
              </>
            )}
          </div>
        </aside>
      )}

      {/* Main Content — same fixed-px container as the header inner,
          so card edges align with the bar in both display modes. */}
      {!isParentShell && !isFullscreenScreen && <PullToRefresh />}
      <main className="rafiq-main flex-1 max-w-[1200px] 2xl:max-w-[1488px] w-full mx-auto px-[12px] sm:px-[20px] xl:px-[24px] pt-[12px] sm:pt-[16px] xl:pt-[28px]">
        {/* سطر علوي واحد مدمج: زرار رجوع صغير + شريط خطة النهارده جنبه،
            بدل سطر مستقل لكل واحد (طلب أبو حازم 2026-12-18). الشريط لازم
            يكون جوه main عشان ياخد إزاحة الـsidebar وإلا بيتقص من اليمين. */}
        {!isParentShell && !isFullscreenScreen && (
          <div className="rafiq-top-row flex items-stretch gap-2 mb-[12px] empty:hidden">
            <BackButton />
            <PlanBanner />
          </div>
        )}
        {isParentShell && <BackButton />}
        {!isParentShell && isFullscreenScreen && <BackButton />}
        {/* انتقال ناعم بين الشاشات بإحساس تطبيق، يحترم تقليل الحركة في CSS. */}
        <div key={pathname} className="rafiq-page-enter">
          {isParentShell ? children : <PlanLockGate>{children}</PlanLockGate>}
        </div>
      </main>

      {/* Mobile Bottom Navigation (kid shell only): five fixed equal
          items, never scrolls sideways. */}
      {!isParentShell && (
      <nav aria-label="التنقل الرئيسي" className="rafiq-bottom-nav xl:hidden fixed bottom-0 inset-x-0 z-40 bg-[#FFFDF9]/95 backdrop-blur-md border-t border-[#E4D9C8] px-[6px] py-[8px] pb-[calc(8px+env(safe-area-inset-bottom,0px))]">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={item.active ? "page" : undefined}
              data-active={item.active ? "true" : undefined}
              className={`rafiq-bottom-nav-item relative flex flex-col items-center justify-center gap-[2px] py-[6px] px-[2px] rounded-[12px] min-h-[52px] flex-1 min-w-0 transition-colors ${
                item.active ? "text-[#C44A20] bg-[#C44A20]/10" : "text-[#5C6370]"
              }`}
            >
              <Icon className="rafiq-bottom-nav-icon" aria-hidden="true" />
              <span className="rafiq-bottom-nav-label">{item.label}</span>
              {"badge" in item && item.badge !== undefined && (
                <span className="rafiq-bottom-nav-badge absolute top-[4px] px-[6px] text-[10px] leading-[16px] font-bold rounded-full bg-[#C44A20] text-[#FFFDF9]">
                  {item.badge}
                </span>
              )}
            </Link>
          );
        })}
      </nav>
      )}
    </div>
  );
}
