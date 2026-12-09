"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, Baby, Volume2, VolumeX, Map as MapIcon, Palette } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { LevelsMapCard } from "@/components/LevelsMapCard";
import { GamificationPanel } from "@/components/GamificationPanel";
import { useApp } from "@/components/AppProvider";

/**
 * خريطة المستويات كاملة (phase 4): the whole station path, plus the
 * «وضع الصغيرين» and sound toggles in one clear place for the child/parent.
 */
export default function LevelsPage() {
  const { activeChild, kidsMode, toggleKidsMode, soundMuted, toggleMute } = useApp();

  return (
    <AppShell>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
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
        <Link
          href="/"
          className="tactile-btn tactile-btn-soft inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-2xl text-sm font-bold"
        >
          <ArrowRight className="w-4 h-4" />
          <span>رجوع للرئيسية</span>
        </Link>
      </div>

      <LevelsMapCard variant="full" />

      <GamificationPanel />

      <section className="mb-7 tactile-card rounded-3xl p-5 sm:p-6 space-y-4">
        <h2 className="text-base sm:text-lg font-extrabold text-[#1F242B] flex items-center gap-2"><Palette className="w-5 h-5 text-[#7A4FB5]" aria-hidden="true" /> شكل التطبيق والصوت</h2>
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
        </div>
        <p className="text-xs sm:text-sm font-bold text-[#5C6370]">
          وضع الصغيرين بيشتغل لوحده لKG وابتدائي، والخط الأصغر للإعدادي وطالع — وتقدر تبدّل بنفسك
          في أي وقت، واختيارك بيتحفظ لكل طفل. صوت رفيق بيطلع على الإجابة الصح والغلط، وزر الكتم
          اللي فوق في الشريط بيتحكم فيه كمان.
        </p>
      </section>
    </AppShell>
  );
}
