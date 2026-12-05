"use client";

import React, { useEffect } from "react";
import { ArrowLeft, RotateCcw, Sparkles } from "lucide-react";
import { playFeedbackSound } from "@/lib/tts";
import { KgStars } from "./KgStars";

export function KgCelebrate({
  stars,
  xp,
  bonusXp,
  unitCompleted,
  hasNextActivity,
  hasNextUnit,
  isPreview,
  soundMuted,
  onNextActivity,
  onNextUnit,
  onReplay,
  onBackToMap,
}: {
  stars: number;
  xp: number;
  bonusXp: number;
  unitCompleted: boolean;
  hasNextActivity: boolean;
  hasNextUnit: boolean;
  isPreview: boolean;
  soundMuted: boolean;
  onNextActivity: () => void;
  onNextUnit: () => void;
  onReplay: () => void;
  onBackToMap: () => void;
}) {
  useEffect(() => {
    playFeedbackSound("complete", !soundMuted);

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) return;

    let cancelled = false;
    import("canvas-confetti")
      .then((mod) => {
        if (cancelled) return;
        const confetti = mod.default;
        confetti({
          particleCount: 55,
          spread: 70,
          origin: { y: 0.6 },
        });
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [soundMuted]);

  const praise =
    stars >= 3
      ? "شاطر جداً يا بطل! 🌟"
      : stars === 2
        ? "ممتاز! كمل اللعب! 🎉"
        : "أحسنت! خلّصت التحدي! 💪";

  return (
    <div className="tactile-card rounded-3xl p-6 sm:p-8 text-center space-y-5 bg-gradient-to-b from-[#FFFDF9] to-[#FAF3E4] border-2 border-[#E6A817]/50">
      <div className="text-6xl leading-none">🦉</div>
      <h2 className="text-2xl sm:text-3xl font-extrabold text-[#1F242B]">{praise}</h2>

      <div className="flex justify-center py-1">
        <KgStars stars={stars} size="lg" />
      </div>

      {!isPreview ? (
        <div className="flex flex-wrap items-center justify-center gap-2">
          {xp > 0 ? (
            <span className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[#146B5E]/12 text-[#146B5E] text-sm font-extrabold">
              <Sparkles className="w-4 h-4" />
              <span>+{xp} نقطة خبرة</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[#F2EADB] text-[#5C6370] text-xs font-bold">
              تم احتساب النجوم!
            </span>
          )}
          {unitCompleted && bonusXp > 0 && (
            <span className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[#E6A817]/20 text-[#8A5A00] text-sm font-extrabold">
              🏆 مكافأة إتمام الوحدة +{bonusXp} نقطة!
            </span>
          )}
        </div>
      ) : (
        <p className="text-xs font-bold text-[#5C6370]">معاينة ولي الأمر — لم يتم حفظ تقدم</p>
      )}

      <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
        {hasNextActivity ? (
          <button
            type="button"
            onClick={onNextActivity}
            className="tactile-btn tactile-btn-primary min-h-[60px] px-7 py-3 rounded-2xl text-base sm:text-lg font-extrabold inline-flex items-center gap-2 cursor-pointer"
          >
            <span>النشاط الجاي</span>
            <ArrowLeft className="w-5 h-5" />
          </button>
        ) : hasNextUnit ? (
          <button
            type="button"
            onClick={onNextUnit}
            className="tactile-btn tactile-btn-primary min-h-[60px] px-7 py-3 rounded-2xl text-base sm:text-lg font-extrabold inline-flex items-center gap-2 cursor-pointer"
          >
            <span>الوحدة التالية</span>
            <ArrowLeft className="w-5 h-5" />
          </button>
        ) : null}

        <button
          type="button"
          onClick={onReplay}
          className="tactile-btn tactile-btn-teal min-h-[56px] px-5 py-3 rounded-2xl text-sm sm:text-base font-extrabold inline-flex items-center gap-2 cursor-pointer"
        >
          <RotateCcw className="w-4 h-4" />
          <span>العب تاني</span>
        </button>

        <button
          type="button"
          onClick={onBackToMap}
          className="tactile-btn tactile-btn-soft min-h-[56px] px-5 py-3 rounded-2xl text-sm sm:text-base font-extrabold cursor-pointer"
        >
          رجوع للخريطة
        </button>
      </div>
    </div>
  );
}
