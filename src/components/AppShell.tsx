"use client";

import { PlanBanner, PlanLockGate } from "./StudyPlanCard";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BookOpen,
  Check,
  ChevronDown,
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
} from "lucide-react";
import { isKgGrade } from "@/lib/grades";
import { useApp } from "./AppProvider";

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
    childrenList,
    activeChild,
    selectChild,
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

  const handlePickChild = async (childId: string) => {
    setSwitcherOpen(false);
    await selectChild(childId);
    if (pathname.startsWith("/folder") || pathname.startsWith("/play")) {
      router.push("/");
    }
  };

  return (
    <div className={`min-h-dvh flex flex-col ${isParentShell ? "pb-8" : "pb-20 xl:pb-8"}`}>
      {/* Top Desktop/Tablet Navigation */}
      <header
        className={`sticky top-0 z-40 backdrop-blur-md border-b ${
          isParentShell ? "bg-[#1F242B] border-[#1F242B]" : "bg-[#FAF6EE]/92 border-[#E4D9C8]"
        }`}
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-3">
          {/* Brand */}
          <Link href="/" className="flex items-center gap-2.5 group shrink-0 min-h-[44px] min-w-[44px]">
            <div className="w-10 h-10 rounded-2xl bg-[#C44A20] text-[#FFFDF9] flex items-center justify-center shadow-[0_3px_0_0_#8E3414] group-hover:scale-105 transition-transform">
              <BookOpen className="w-5 h-5" />
            </div>
            <div className={`leading-tight hidden sm:block ${isParentShell ? "" : "xl:hidden 2xl:block"}`}>
              <div className={`font-bold text-lg tracking-tight ${isParentShell ? "text-[#FFFDF9]" : "text-[#1F242B]"}`}>
                {isParentShell ? "رفيق | ولي الأمر" : "رفيق"}
              </div>
              <div className={`text-[11px] ${isParentShell ? "text-[#E4D9C8]" : "text-[#5C6370]"}`}>
                {isParentShell ? "منطقة الأهل للإدارة والمتابعة" : "رفيقك في المذاكرة"}
              </div>
            </div>
          </Link>

          {/* Desktop Links */}
          <nav className={`${isParentShell ? "hidden" : "hidden xl:flex"} items-center gap-1.5 bg-[#F2EADB] p-1 rounded-2xl border border-[#E4D9C8]`}>
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-2 px-3 py-2 min-h-[44px] rounded-xl text-sm font-semibold whitespace-nowrap transition-all ${
                    item.active
                      ? "bg-[#FFFDF9] text-[#1F242B] shadow-sm border border-[#E4D9C8]"
                      : "text-[#5C6370] hover:text-[#1F242B]"
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                  {item.badge !== undefined && (
                    <span className="px-1.5 py-0.5 text-[11px] font-bold rounded-full bg-[#C44A20] text-[#FFFDF9]">
                      {item.badge}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>

          {/* Active Child Badge / Switcher + Counters + Sound Toggle */}
          <div className="flex items-center gap-1 sm:gap-2">
            {!isParentShell && !authenticated && studentAuthenticated && activeChild && (
              <div className="flex items-center gap-1.5">
                <div className="flex items-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] text-xs sm:text-sm font-bold text-[#1F242B]">
                  <span className="text-base leading-none">{activeChild.avatar || "🦁"}</span>
                  <span className="max-w-[56px] sm:max-w-[120px] truncate">{activeChild.name}</span>
                </div>
                <button
                  type="button"
                  onClick={studentLogout}
                  title="تسجيل الخروج"
                  aria-label="تسجيل الخروج"
                  className="flex items-center justify-center gap-1 min-w-[44px] px-2.5 sm:px-3 py-1.5 min-h-[44px] rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] hover:border-[#C93B3B] text-xs font-bold text-[#C93B3B] transition-colors cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span className="hidden sm:inline xl:hidden 2xl:inline whitespace-nowrap">تسجيل الخروج</span>
                </button>
              </div>
            )}

            {authenticated && (
              <div className="flex items-center gap-1.5">
                {activeChild && (
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setSwitcherOpen((v) => !v)}
                      className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 min-h-[44px] rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] hover:border-[#2457A7] text-xs sm:text-sm font-bold text-[#1F242B] cursor-pointer"
                      title="تبديل ملف الطفل (ولي الأمر)"
                    >
                      <span className="text-base leading-none">{activeChild.avatar || "🦁"}</span>
                      <span className="max-w-[56px] sm:max-w-[120px] truncate">{activeChild.name}</span>
                      <ChevronDown className="w-3.5 h-3.5 text-[#5C6370]" />
                    </button>

                    {switcherOpen && (
                      <>
                        <div
                          className="fixed inset-0 z-40"
                          onClick={() => setSwitcherOpen(false)}
                        />
                        <div className="absolute left-0 mt-2 w-60 rounded-2xl bg-[#FFFDF9] border border-[#E4D9C8] shadow-xl p-2 z-50 space-y-1">
                          <div className="px-2.5 py-1 text-[11px] font-bold text-[#5C6370]">
                            اختر ملف الطفل:
                          </div>
                          {childrenList.map((ch) => {
                            const isCurrent = ch.id === activeChild.id;
                            return (
                              <button
                                key={ch.id}
                                type="button"
                                onClick={() => handlePickChild(ch.id)}
                                className={`w-full px-2.5 py-2 rounded-xl flex items-center justify-between gap-2 text-right transition-colors cursor-pointer ${
                                  isCurrent
                                    ? "bg-[#F2EADB] text-[#1F242B] font-extrabold"
                                    : "hover:bg-[#FAF6EE] text-[#1F242B] font-semibold"
                                }`}
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="text-xl">{ch.avatar}</span>
                                  <div className="min-w-0">
                                    <div className="text-xs font-bold truncate">{ch.name}</div>
                                    {ch.grade_level && (
                                      <div className="text-[10px] text-[#5C6370] truncate">
                                        {ch.grade_level}
                                      </div>
                                    )}
                                  </div>
                                </div>
                                {isCurrent && <Check className="w-4 h-4 text-[#146B5E] shrink-0" />}
                              </button>
                            );
                          })}
                          <div className="pt-1 border-t border-[#E4D9C8]">
                            <Link
                              href="/parent?tab=children"
                              onClick={() => setSwitcherOpen(false)}
                              className="w-full px-2.5 py-2 rounded-xl text-xs font-bold text-[#2457A7] hover:bg-[#2457A7]/8 flex items-center gap-1.5"
                            >
                              <UserPlus className="w-3.5 h-3.5" />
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
                  className="flex items-center justify-center gap-1 min-w-[44px] px-2.5 py-1.5 min-h-[44px] rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] hover:border-[#C93B3B] text-xs font-bold text-[#C93B3B] transition-colors cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span className={`${isParentShell ? "hidden sm:inline" : "hidden sm:inline xl:hidden 2xl:inline"} whitespace-nowrap`}>خروج ولي الأمر</span>
                </button>
              </div>
            )}

            {!isParentShell && (
            <>
            <div
              title="أيام الاستمرار المتتالية"
              className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] text-sm font-bold text-[#1F242B]"
            >
              <Flame className="w-4 h-4 text-[#C44A20]" />
              <span>{stats.streakDays}</span>
            </div>

            <div
              title="مجموع النجوم"
              className="flex items-center gap-1 px-2 sm:px-3 py-1.5 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] text-xs sm:text-sm font-bold text-[#1F242B]"
            >
              <Star className="w-4 h-4 text-[#E6A817] fill-[#E6A817]" />
              <span>{stats.totalStars}</span>
            </div>

            <button
              type="button"
              onClick={toggleKidsMode}
              title={kidsMode ? "وضع الصغيرين شغّال — دوس للخط الأصغر" : "تشغيل وضع الصغيرين (خط وأزرار أكبر)"}
              aria-pressed={kidsMode}
              aria-label="وضع الصغيرين"
              className={`h-11 shrink-0 px-2.5 rounded-xl border flex items-center gap-1.5 text-xs font-extrabold transition-colors cursor-pointer ${
                kidsMode
                  ? "bg-[#146B5E]/12 border-[#146B5E]/40 text-[#146B5E]"
                  : "bg-[#FFFDF9] border-[#E4D9C8] text-[#5C6370] hover:text-[#1F242B]"
              }`}
            >
              <Baby className="w-4 h-4" />
              <span className="hidden 2xl:inline whitespace-nowrap">الصغيرين</span>
            </button>

            <button
              type="button"
              onClick={toggleMute}
              title={soundMuted ? "تشغيل المؤثرات الصوتية" : "كتم المؤثرات الصوتية"}
              className="w-11 h-11 shrink-0 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] flex items-center justify-center text-[#5C6370] hover:text-[#1F242B] transition-colors cursor-pointer"
              aria-label={soundMuted ? "تشغيل الصوت" : "كتم الصوت"}
            >
              {soundMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>

            {!authenticated && (
              <Link
                href="/parent"
                title="دخول ولي الأمر"
                aria-label="دخول ولي الأمر"
                className="w-11 h-11 shrink-0 rounded-xl bg-[#F2EADB] border border-[#E4D9C8] flex items-center justify-center text-[#5C6370] hover:text-[#1F242B] transition-colors"
              >
                <Lock className="w-4 h-4" />
              </Link>
            )}
            </>
            )}

            {isParentShell && !authenticated && (
              <Link
                href="/login"
                className="inline-flex items-center gap-1.5 px-3.5 min-h-[44px] rounded-xl bg-[#FFFDF9] text-[#1F242B] text-xs sm:text-sm font-extrabold"
              >
                <Home className="w-4 h-4" />
                <span>دخول الطالب</span>
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      {!isParentShell && <PlanBanner />}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 pt-5 sm:pt-7">
        {isParentShell ? children : <PlanLockGate>{children}</PlanLockGate>}
      </main>

      {/* Mobile Bottom Navigation (kid shell only) */}
      {!isParentShell && (
      <nav className="xl:hidden fixed bottom-0 inset-x-0 z-40 bg-[#FFFDF9]/95 backdrop-blur-md border-t border-[#E4D9C8] px-1.5 py-2 flex items-center justify-around">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`relative flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl min-h-[48px] transition-colors ${
                navItems.length > 5 ? "px-0.5 min-w-[52px] flex-1" : "px-1.5 min-w-[64px]"
              } ${
                item.active ? "text-[#C44A20] bg-[#C44A20]/10" : "text-[#5C6370]"
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[11px] font-bold text-center leading-tight">{item.label}</span>
              {item.badge !== undefined && (
                <span className="absolute top-1 left-3 px-1.5 text-[10px] font-bold rounded-full bg-[#C44A20] text-[#FFFDF9]">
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
