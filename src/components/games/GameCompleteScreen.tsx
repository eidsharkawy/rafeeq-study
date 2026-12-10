"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import confetti from "canvas-confetti";
import { RotateCcw, Sparkles, Star, Trophy } from "lucide-react";
import { RewardsCelebration } from "../RewardsCelebration";
import { RafiqFace } from "../learn/RafiqFace";

interface GameCompleteScreenProps {
  score: number;
  total: number;
  starsEarned: number;
  backHref: string;
  backLabel?: string;
  wrongCount?: number;
  onRetryAll: () => void;
  onRetryWrong?: () => void;
}

export function GameCompleteScreen({
  score,
  total,
  starsEarned,
  backHref,
  backLabel = "العودة للدرس",
  wrongCount = 0,
  onRetryAll,
  onRetryWrong,
}: GameCompleteScreenProps) {
  const accuracy = total > 0 ? Math.round((score / total) * 100) : 100;

  useEffect(() => {
    // Floating Rafiq celebrates the finished task too.
    try {
      window.dispatchEvent(new CustomEvent("rafiq:celebrate"));
    } catch { /* non-browser render */ }
    if (accuracy >= 60) {
      confetti({
        particleCount: 70,
        spread: 65,
        origin: { y: 0.65 },
        colors: ["#C44A20", "#146B5E", "#E6A817", "#2457A7"],
      });
    }
  }, [accuracy]);

  const title =
    accuracy >= 90
      ? "ممتاز يا بطل! أداء رائع جداً"
      : accuracy >= 70
        ? "شاطر جداً! استمر في التقدم"
        : accuracy >= 50
          ? "بداية جيدة! المراجعة تجعلك أقوى"
          : "لا بأس! جرب مراجعة الأخطاء الآن";

  return (
    <div className="max-w-xl mx-auto tactile-card rounded-3xl p-6 sm:p-9 text-center space-y-6">
      <RewardsCelebration delayMs={1500} />
      <div className="flex items-end justify-center gap-3">
        <RafiqFace mood={accuracy >= 50 ? "happy" : "thinking"} feedback={false} />
        <div className="w-20 h-20 rounded-3xl bg-[#E6A817]/15 text-[#E6A817] flex items-center justify-center">
          <Trophy className="w-10 h-10" />
        </div>
      </div>

      <div className="space-y-1.5">
        <h2 className="text-2xl sm:text-3xl font-extrabold text-[#1F242B]">{title}</h2>
        <p className="text-sm text-[#5C6370]">تم حفظ نتيجتك وتحديث مستوى الكلمات تلقائياً</p>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <div className="p-3.5 rounded-2xl bg-[#F2EADB] border border-[#E4D9C8]">
          <div className="text-2xl font-extrabold text-[#146B5E]">
            {score}/{total}
          </div>
          <div className="text-xs font-bold text-[#5C6370] mt-0.5">النتيجة</div>
        </div>
        <div className="p-3.5 rounded-2xl bg-[#F2EADB] border border-[#E4D9C8]">
          <div className="text-2xl font-extrabold text-[#2457A7]">{accuracy}%</div>
          <div className="text-xs font-bold text-[#5C6370] mt-0.5">الدقة</div>
        </div>
        <div className="p-3.5 rounded-2xl bg-[#E6A817]/15 border border-[#E6A817]/40">
          <div className="text-2xl font-extrabold text-[#9A6B16] flex items-center justify-center gap-1">
            <span>+{starsEarned}</span>
            <Star className="w-5 h-5 fill-[#E6A817] text-[#E6A817]" />
          </div>
          <div className="text-xs font-bold text-[#9A6B16] mt-0.5">نجوم</div>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
        {wrongCount > 0 && onRetryWrong && (
          <button
            type="button"
            onClick={onRetryWrong}
            className="tactile-btn tactile-btn-primary w-full sm:w-auto px-5 py-3 rounded-2xl text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            <span>أعد الأخطاء فقط ({wrongCount})</span>
          </button>
        )}

        <button
          type="button"
          onClick={onRetryAll}
          className="tactile-btn tactile-btn-teal w-full sm:w-auto px-5 py-3 rounded-2xl text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
        >
          <RotateCcw className="w-4 h-4" />
          <span>العب من جديد</span>
        </button>

        <Link
          href={backHref}
          className="tactile-btn tactile-btn-soft w-full sm:w-auto px-5 py-3 rounded-2xl text-sm font-bold inline-flex items-center justify-center"
        >
          {backLabel}
        </Link>
      </div>
    </div>
  );
}
