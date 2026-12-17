"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Baby, BookOpenCheck, ChevronLeft, School, ScrollText, Volume2, VolumeX, Map as MapIcon, Palette } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { LevelsMapCard } from "@/components/LevelsMapCard";
import { GamificationPanel } from "@/components/GamificationPanel";
import { useApp } from "@/components/AppProvider";
import { NewBadge } from "@/components/NewBadge";
import { StudentThemePicker } from "@/components/StudentThemePicker";
import { StudentProfileSettings } from "@/components/StudentProfileSettings";
import { SCHOOL_WORLD_ROUTE } from "@/lib/school-world";

/**
 * خريطة المستويات كاملة (phase 4): the whole station path, plus the
 * «وضع الصغيرين» and sound toggles in one clear place for the child/parent.
 */
export default function LevelsPage() {
  const { activeChild, kidsMode, toggleKidsMode, soundMuted, toggleMute, gameMode, setGameMode } = useApp();
  const [gameModeError, setGameModeError] = useState("");
  const [savingGameMode, setSavingGameMode] = useState(false);

  const handleToggleGameMode = async () => {
    setGameModeError("");
    setSavingGameMode(true);
    const res = await setGameMode(!gameMode);
    setSavingGameMode(false);
    if (!res.ok) {
      setGameModeError(res.error || "معرفناش نحفظ وضع اللعب دلوقتي. جرّب تاني.");
    }
  };

  // «إعداداتي ومظهر رفيق» links land here: bring the settings section
  // (theme picker first) to the top of the screen instead of leaving
  // the student at the levels map with settings buried below it.
  useEffect(() => {
    if (window.location.hash === "#student-settings") {
      document.getElementById("student-settings")?.scrollIntoView({ block: "start" });
    }
  }, []);

  return (
    <AppShell>
      <div className="mb-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1F242B] flex items-center gap-2.5">
            <span className="w-11 h-11 rounded-2xl bg-[#146B5E]/12 text-[#146B5E] flex items-center justify-center shrink-0">
              <MapIcon className="w-6 h-6" aria-hidden="true" />
            </span>
            رحلة {activeChild?.name || "البطل"}
          </h1>
          <p className="text-sm font-bold text-[#5C6370] mt-1">
            كل محطة بتفتح لما تجمع نقاطها. رفيق واقف معاك عند محطتك الحالية — دوس عليها وكمّل!
          </p>
        </div>
      </div>

      <section id="student-settings" data-testid="student-settings" className="mb-7 scroll-mt-24 tactile-card rounded-3xl p-5 sm:p-6 space-y-5">
        <h2 className="text-base sm:text-lg font-extrabold text-[#1F242B] flex items-center gap-2"><Palette className="w-5 h-5 text-[#7A4FB5]" aria-hidden="true" /> إعداداتي وشكل التطبيق والصوت</h2>
        <StudentProfileSettings />
        <StudentThemePicker />
        <div className="border-t border-[#E4D9C8] pt-4 space-y-4">
        <Link
          href="/my-books"
          data-testid="my-books-link-settings"
          className="tactile-card tactile-card-interactive flex min-h-[72px] items-center gap-3 rounded-3xl p-4 text-right"
        >
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#146B5E]/12 text-[#146B5E]">
            <BookOpenCheck className="h-6 w-6" aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-2 font-extrabold text-[#1F242B]">
              اختيار كتبي
            </span>
            <span className="mt-0.5 block text-sm font-bold text-[#5C6370]">
              علّم على الكتب اللي تظهر عندك في كل مادة، وشيل اللي مش بتذاكر منه
            </span>
          </span>
          <ChevronLeft className="h-5 w-5 shrink-0 text-[#146B5E]" aria-hidden="true" />
        </Link>
        <Link
          href="/my-history"
          data-testid="my-history-link-settings"
          className="tactile-card tactile-card-interactive flex min-h-[72px] items-center gap-3 rounded-3xl p-4 text-right"
        >
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#2457A7]/12 text-[#2457A7]">
            <ScrollText className="h-6 w-6" aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-2 font-extrabold text-[#1F242B]">
              سجلي 📜 <NewBadge featureId="student-history" />
            </span>
            <span className="mt-0.5 block text-sm font-bold text-[#5C6370]">
              امتحاناتي وتحدياتي وتدريباتي ودرجاتي ونقطي كلها هنا
            </span>
          </span>
          <ChevronLeft className="h-5 w-5 shrink-0 text-[#2457A7]" aria-hidden="true" />
        </Link>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={toggleKidsMode}
            aria-pressed={kidsMode}
            className={`tactile-btn min-h-[52px] px-5 py-3 rounded-2xl font-bold inline-flex items-center gap-2 cursor-pointer ${
              kidsMode ? "tactile-btn-teal" : "tactile-btn-soft"
            }`}
          >
            <Baby className="w-5 h-5" />
            <span>وضع الصغيرين: {kidsMode ? "شغّال (خط وأزرار أكبر)" : "مقفول"}</span>
          </button>
          <button
            type="button"
            onClick={toggleMute}
            aria-pressed={soundMuted}
            className={`tactile-btn min-h-[52px] px-5 py-3 rounded-2xl font-bold inline-flex items-center gap-2 cursor-pointer ${
              soundMuted ? "tactile-btn-soft" : "tactile-btn-teal"
            }`}
          >
            {soundMuted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
            <span>صوت رفيق: {soundMuted ? "مكتوم" : "شغّال"}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleToggleGameMode()}
            disabled={savingGameMode}
            aria-pressed={gameMode}
            data-testid="settings-game-mode-toggle"
            className={`tactile-btn min-h-[52px] px-5 py-3 rounded-2xl font-bold inline-flex items-center gap-2 cursor-pointer ${
              gameMode ? "tactile-btn-teal" : "tactile-btn-soft"
            }`}
          >
            <School className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span>وضع عالم المدرسة: {gameMode ? "شغّال" : "مقفول"}</span>
          </button>
          {gameMode && (
            <Link
              href={SCHOOL_WORLD_ROUTE}
              data-testid="settings-school-world-link"
              className="tactile-btn tactile-btn-primary min-h-[52px] px-5 py-3 rounded-2xl font-extrabold inline-flex items-center gap-2"
            >
              <span>ادخل عالم المدرسة</span>
              <ChevronLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
            </Link>
          )}
        </div>
        {gameModeError && (
          <p role="alert" className="text-xs sm:text-sm font-extrabold text-[#C93B3B]">
            {gameModeError}
          </p>
        )}
        <p className="text-xs sm:text-sm font-bold text-[#5C6370]">
          وضع الصغيرين بيشتغل لوحده لKG وابتدائي، والخط الأصغر للإعدادي وطالع — وتقدر تبدّل بنفسك
          في أي وقت، واختيارك بيتحفظ لكل طفل. صوت رفيق بيطلع على الإجابة الصح والغلط، وزر الكتم
          اللي فوق في الشريط بيتحكم فيه كمان.
        </p>
        </div>
      </section>

      <LevelsMapCard variant="full" />

      <GamificationPanel />

    </AppShell>
  );
}
