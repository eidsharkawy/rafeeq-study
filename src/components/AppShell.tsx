"use client";

import { PlanBanner, PlanLockGate } from "./StudyPlanCard";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BookOpen,
  Check,
  ChevronDown,
  Ellipsis,
  Flame,
  Home,
  Library,
  Lock,
  LogOut,
  NotebookPen,
  ShieldCheck,
  Sparkles,
  Star,
  UserPlus,
  Volume2,
  VolumeX,
  Baby,
  CalendarCheck,
  Headphones,
  ClipboardCheck,
  Moon,
  Sun,
  Type,
} from "lucide-react";
import { isKgGrade } from "@/lib/grades";
import { useApp } from "./AppProvider";
import { BackButton } from "./BackButton";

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

// Primary nav stays inline at laptop widths (1280–1535); the rest
// (library, lectures, parent) moves into the «المزيد» dropdown
// there and returns inline from 2xl (1536px).
const PRIMARY_NAV_HREFS = new Set(["/", "/homework", "/daily-review", "/quizzes", "/weak-words"]);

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
  } = useApp();
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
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

  // «المزيد» closes on navigation and on Escape.
  useEffect(() => {
    setMoreOpen(false);
  }, [pathname]);
  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMoreOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [moreOpen]);

  const allNavItems = [
    { href: "/", label: "مذاكرتي", icon: Home, active: pathname === "/" || pathname.startsWith("/folder") },
    {
      href: "/homework",
      label: "حل الواجب",
      icon: NotebookPen,
      active: pathname.startsWith("/homework"),
    },
    {
      href: "/library",
      label: "المكتبة",
      icon: Library,
      active: pathname.startsWith("/library"),
    },
    ...((stats.lecturesCount || 0) > 0 || pathname.startsWith("/lectures")
      ? [
          {
            href: "/lectures",
            label: "المحاضرات",
            icon: Headphones,
            active: pathname.startsWith("/lectures"),
          },
        ]
      : []),
    {
      href: "/daily-review",
      label: "مراجعة اليوم",
      icon: CalendarCheck,
      active: pathname.startsWith("/review") || pathname.startsWith("/daily-review"),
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
    {
      href: "/weak-words",
      label: "الكلمات الصعبة",
      icon: Sparkles,
      badge: stats.weakWordsCount > 0 ? stats.weakWordsCount : undefined,
      active: pathname.startsWith("/weak-words"),
    },
    {
      href: "/parent",
      label: "ولي الأمر",
      icon: authenticated ? ShieldCheck : Lock,
      active: pathname.startsWith("/parent"),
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
  const navItems = isKgStudent
    ? kgNavItems
    : authenticated
      ? allNavItems
      : allNavItems.filter((i) => i.href !== "/parent");

  // Desktop top nav: «ولي الأمر» is always present here — for a signed-in
  // child it lives in «المزيد» at laptop widths (the standalone lock icon
  // only shows below xl, where the top nav is hidden). KG items are all
  // primary, so KG never gets a «المزيد» menu.
  const desktopNavItems = isKgStudent ? kgNavItems : allNavItems;
  const primaryNavItems = isKgStudent
    ? kgNavItems
    : desktopNavItems.filter((i) => PRIMARY_NAV_HREFS.has(i.href));
  const secondaryNavItems = isKgStudent
    ? []
    : desktopNavItems.filter((i) => !PRIMARY_NAV_HREFS.has(i.href));
  const secondaryActive = secondaryNavItems.some((i) => i.active);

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
    <div className={`rafiq-shell min-h-dvh flex flex-col ${isParentShell ? "pb-[32px]" : "pb-[92px] xl:pb-[32px]"}`}>
      {/* Top Desktop/Tablet Navigation */}
      <header
        className={`sticky top-0 z-40 backdrop-blur-md border-b ${
          isParentShell ? "bg-[#1F242B] border-[#1F242B]" : "bg-[#FAF6EE]/92 border-[#E4D9C8]"
        }`}
      >
        <div className="max-w-[1200px] 2xl:max-w-[1488px] mx-auto px-[16px] sm:px-[24px] h-[68px] flex items-center justify-between gap-[8px]">
          {/* Brand: icon only at laptop widths (1280–1535) in the kid shell,
              name returns from 2xl; name + tagline below xl where there is room. */}
          <Link href="/" className="flex items-center gap-[10px] group shrink-0 min-h-[44px] min-w-[44px]">
            <div className="w-[40px] h-[40px] shrink-0 rounded-[16px] bg-[#C44A20] text-[#FFFDF9] flex items-center justify-center shadow-[0_3px_0_0_#8E3414] group-hover:scale-105 transition-transform">
              <BookOpen className="w-[20px] h-[20px]" />
            </div>
            <div className={`leading-tight hidden sm:block ${isParentShell ? "" : "xl:hidden 2xl:block"}`}>
              <div className={`font-bold text-[18px] leading-[22px] tracking-tight whitespace-nowrap ${isParentShell ? "text-[#FFFDF9]" : "text-[#1F242B]"}`}>
                {isParentShell ? "رفيق | ولي الأمر" : "رفيق"}
              </div>
              <div className={`text-[11px] leading-[14px] whitespace-nowrap ${isParentShell ? "text-[#E4D9C8]" : "text-[#5C6370] xl:hidden"}`}>
                {isParentShell ? "منطقة الأهل للإدارة والمتابعة" : "رفيقك في المذاكرة"}
              </div>
            </div>
          </Link>

          {/* Desktop Links */}
          <nav className={`${isParentShell ? "hidden" : "hidden xl:flex"} relative items-center gap-[4px] bg-[#F2EADB] p-[4px] rounded-[16px] border border-[#E4D9C8]`}>
            {primaryNavItems.map((item) => {
              const Icon = item.icon;
              return (
                <Link key={item.href} href={item.href} className={navLinkClass(item.active)}>
                  <Icon className="w-[16px] h-[16px] shrink-0" />
                  <span>{item.label}</span>
                  {navBadge("badge" in item ? item.badge : undefined)}
                </Link>
              );
            })}

            {/* Secondary items: inline only from 2xl */}
            {secondaryNavItems.map((item) => {
              const Icon = item.icon;
              return (
                <Link key={item.href} href={item.href} className={`${navLinkClass(item.active)} hidden 2xl:flex`}>
                  <Icon className="w-[16px] h-[16px] shrink-0" />
                  <span>{item.label}</span>
                  {navBadge("badge" in item ? item.badge : undefined)}
                </Link>
              );
            })}

            {/* «المزيد»: secondary items at laptop widths (1280–1535) */}
            {secondaryNavItems.length > 0 && (
              <div className="relative 2xl:hidden">
                <button
                  type="button"
                  onClick={() => setMoreOpen((v) => !v)}
                  aria-haspopup="menu"
                  aria-expanded={moreOpen}
                  className={`${navLinkClass(secondaryActive || moreOpen)} cursor-pointer`}
                >
                  <Ellipsis className="w-[16px] h-[16px] shrink-0" />
                  <span>المزيد</span>
                  <ChevronDown className={`w-[14px] h-[14px] shrink-0 transition-transform ${moreOpen ? "rotate-180" : ""}`} />
                </button>

                {moreOpen && (
                  <>
                    <div className="fixed inset-0 z-40" onClick={() => setMoreOpen(false)} />
                    <div
                      role="menu"
                      className="absolute start-0 top-full mt-[8px] w-[224px] rounded-[16px] bg-[#FFFDF9] border border-[#E4D9C8] shadow-xl p-[6px] z-50 space-y-[2px]"
                    >
                      {secondaryNavItems.map((item) => {
                        const Icon = item.icon;
                        return (
                          <Link
                            key={item.href}
                            href={item.href}
                            role="menuitem"
                            onClick={() => setMoreOpen(false)}
                            className={`flex items-center gap-[8px] px-[10px] min-h-[42px] rounded-[12px] text-[14px] font-semibold whitespace-nowrap transition-colors ${
                              item.active
                                ? "bg-[#F2EADB] text-[#1F242B]"
                                : "text-[#5C6370] hover:text-[#1F242B] hover:bg-[#FAF6EE]"
                            }`}
                          >
                            <Icon className="w-[16px] h-[16px] shrink-0" />
                            <span className="flex-1">{item.label}</span>
                            {navBadge("badge" in item ? item.badge : undefined)}
                          </Link>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            )}
          </nav>

          {/* Active Child Badge / Switcher + Counters + Sound Toggle */}
          <div className="flex items-center gap-[5px] shrink-0">
            {!isParentShell && !authenticated && studentAuthenticated && activeChild && (
              <div className="flex items-center gap-[5px]">
                <div
                  title={activeChild.name}
                  className="flex items-center gap-[6px] px-[8px] min-h-[42px] rounded-[12px] bg-[#FFFDF9] border border-[#E4D9C8] text-[13px] sm:text-[14px] font-bold text-[#1F242B]"
                >
                  <span className="text-[16px] leading-none shrink-0">{activeChild.avatar || "🦁"}</span>
                  <span className="max-w-[52px] sm:max-w-[128px] 2xl:max-w-[160px] truncate">{activeChild.name}</span>
                </div>
                <button
                  type="button"
                  onClick={studentLogout}
                  title="تسجيل الخروج"
                  aria-label="تسجيل الخروج"
                  className="flex items-center justify-center w-[40px] h-[40px] sm:w-[42px] sm:h-[42px] shrink-0 rounded-[12px] bg-[#FFFDF9] border border-[#E4D9C8] hover:border-[#C93B3B] text-[#C93B3B] transition-colors cursor-pointer"
                >
                  <LogOut className="w-[16px] h-[16px]" />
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
                      className="flex items-center gap-[6px] px-[8px] min-h-[42px] rounded-[12px] bg-[#FFFDF9] border border-[#E4D9C8] hover:border-[#2457A7] text-[13px] sm:text-[14px] font-bold text-[#1F242B] cursor-pointer"
                      title={activeChild.name}
                    >
                      <span className="text-[16px] leading-none shrink-0">{activeChild.avatar || "🦁"}</span>
                      <span className="max-w-[52px] sm:max-w-[128px] 2xl:max-w-[160px] truncate">{activeChild.name}</span>
                      <ChevronDown className="w-[14px] h-[14px] shrink-0 text-[#5C6370]" />
                    </button>

                    {switcherOpen && (
                      <>
                        <div
                          className="fixed inset-0 z-40"
                          onClick={() => setSwitcherOpen(false)}
                        />
                        <div className="absolute left-0 mt-[8px] w-[240px] rounded-[16px] bg-[#FFFDF9] border border-[#E4D9C8] shadow-xl p-[8px] z-50 space-y-[4px]">
                          <div className="px-[10px] py-[4px] text-[11px] font-bold text-[#5C6370]">
                            اختر ملف الطفل:
                          </div>
                          {childrenList.map((ch) => {
                            const isCurrent = ch.id === activeChild.id;
                            return (
                              <button
                                key={ch.id}
                                type="button"
                                onClick={() => handlePickChild(ch.id)}
                                className={`w-full px-[10px] py-[8px] min-h-[42px] rounded-[12px] flex items-center justify-between gap-[8px] text-right transition-colors cursor-pointer ${
                                  isCurrent
                                    ? "bg-[#F2EADB] text-[#1F242B] font-extrabold"
                                    : "hover:bg-[#FAF6EE] text-[#1F242B] font-semibold"
                                }`}
                              >
                                <div className="flex items-center gap-[8px] min-w-0">
                                  <span className="text-[20px] leading-none">{ch.avatar}</span>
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
                  title="خروج ولي الأمر للتحويل لشاشة دخول الطالب"
                  aria-label="خروج ولي الأمر"
                  className={
                    isParentShell
                      ? "flex items-center justify-center gap-[6px] px-[12px] min-h-[42px] shrink-0 rounded-[12px] bg-[#FFFDF9] border border-[#E4D9C8] hover:border-[#C93B3B] text-[13px] font-bold text-[#C93B3B] transition-colors cursor-pointer"
                      : "flex items-center justify-center w-[40px] h-[40px] sm:w-[42px] sm:h-[42px] shrink-0 rounded-[12px] bg-[#FFFDF9] border border-[#E4D9C8] hover:border-[#C93B3B] text-[#C93B3B] transition-colors cursor-pointer"
                  }
                >
                  <LogOut className="w-[16px] h-[16px]" />
                  {isParentShell && <span className="hidden sm:inline whitespace-nowrap">خروج ولي الأمر</span>}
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
              className="flex items-center gap-[5px] px-[7px] sm:px-[8px] min-h-[42px] rounded-[12px] bg-[#FFFDF9] border border-[#E4D9C8] text-[13px] sm:text-[14px] font-bold text-[#1F242B]"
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
              className={`w-[40px] h-[40px] sm:w-[42px] sm:h-[42px] shrink-0 rounded-[12px] border flex items-center justify-center transition-colors cursor-pointer ${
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
              className={`w-[40px] h-[40px] sm:w-[42px] sm:h-[42px] shrink-0 rounded-[12px] border flex items-center justify-center transition-colors cursor-pointer ${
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
              className={`hidden sm:flex w-[42px] h-[42px] shrink-0 rounded-[12px] border items-center justify-center transition-colors cursor-pointer ${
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
              className="hidden sm:flex w-[42px] h-[42px] shrink-0 rounded-[12px] bg-[#FFFDF9] border border-[#E4D9C8] items-center justify-center text-[#5C6370] hover:text-[#1F242B] transition-colors cursor-pointer"
              aria-label={soundMuted ? "تشغيل الصوت" : "كتم الصوت"}
            >
              {soundMuted ? <VolumeX className="w-[16px] h-[16px]" /> : <Volume2 className="w-[16px] h-[16px]" />}
            </button>

            {/* Parent entry below xl; at xl+ it lives in «المزيد» / inline nav. */}
            {!authenticated && (
              <Link
                href="/parent"
                title="دخول ولي الأمر"
                aria-label="دخول ولي الأمر"
                className="flex xl:hidden w-[40px] h-[40px] sm:w-[42px] sm:h-[42px] shrink-0 rounded-[12px] bg-[#F2EADB] border border-[#E4D9C8] items-center justify-center text-[#5C6370] hover:text-[#1F242B] transition-colors"
              >
                <Lock className="w-[16px] h-[16px]" />
              </Link>
            )}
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

      {/* Main Content — same fixed-px container as the header inner,
          so card edges align with the bar in both display modes. */}
      {!isParentShell && <PlanBanner />}
      <main className="rafiq-main flex-1 max-w-[1200px] 2xl:max-w-[1488px] w-full mx-auto px-[16px] sm:px-[24px] pt-[20px] sm:pt-[28px]">
        {/* زرار رجوع موحّد أعلى كل صفحة فرعية (مخفي في الرئيسية/الطباعة). */}
        <BackButton />
        {isParentShell ? children : <PlanLockGate>{children}</PlanLockGate>}
      </main>

      {/* Mobile Bottom Navigation (kid shell only). Scrolls sideways
          instead of overflowing when there are many items. */}
      {!isParentShell && (
      <nav className="rafiq-bottom-nav xl:hidden fixed bottom-0 inset-x-0 z-40 bg-[#FFFDF9]/95 backdrop-blur-md border-t border-[#E4D9C8] px-[6px] py-[8px] flex items-center justify-start overflow-x-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`relative flex flex-col items-center justify-center gap-[2px] py-[6px] rounded-[12px] min-h-[48px] flex-1 shrink-0 transition-colors ${
                navItems.length > 5 ? "px-[2px] min-w-[52px]" : "px-[6px] min-w-[64px]"
              } ${
                item.active ? "text-[#C44A20] bg-[#C44A20]/10" : "text-[#5C6370]"
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[11px] font-bold text-center leading-tight">{item.label}</span>
              {"badge" in item && item.badge !== undefined && (
                <span className="absolute top-[4px] left-[12px] px-[6px] text-[10px] font-bold rounded-full bg-[#C44A20] text-[#FFFDF9]">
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
