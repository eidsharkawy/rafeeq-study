"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Award, FileBarChart, Flame, History, Star, TrendingDown, Volume2, BarChart3 } from "lucide-react";
import { speakEnglish } from "@/lib/tts";
import type { PracticeSession, SubjectType, VocabWord } from "@/lib/types";
import { useApp } from "../AppProvider";
import { SUBJECT_META } from "../SubjectBadge";
import { GamificationPanel } from "../GamificationPanel";
import { DailyGoalEditor } from "./DailyGoalEditor";
import { TimesTablesReport } from "./TimesTablesReport";
import { VerifyReport } from "./VerifyReport";

interface ReportPayload {
  stats: {
    totalStars: number;
    totalWords: number;
    masteredWords: number;
    weakWordsCount: number;
    totalSessions: number;
    streakDays: number;
    recentSessions: PracticeSession[];
    subjectAccuracy: Array<{
      subject_type: SubjectType;
      total_score: number;
      total_possible: number;
      sessions_count: number;
    }>;
  };
  weakWords: VocabWord[];
}

const MODE_NAMES: Record<string, string> = {
  flashcards: "بطاقات النطق",
  "vocab-mcq": "اختيار من متعدد",
  "listen-pick": "اسمع واختار",
  "match-pairs": "توصيل الكلمات",
  "spell-builder": "رتّب الحروف",
  "subject-quiz": "اختبار درس",
  "concept-cards": "بطاقات المفاهيم",
  dictation: "الإملاء",
  pronounce: "انطق الكلمة",
};

export function ProgressReportTab() {
  const { settings, activeChild } = useApp();
  const childId = activeChild?.id || "";
  // Payload is tagged with its child: switching children derives back
  // to the loading skeleton during render instead of an effect reset.
  const [loaded, setLoaded] = useState<{ childId: string; data: ReportPayload } | null>(null);
  const data = loaded && loaded.childId === childId ? loaded.data : null;

  useEffect(() => {
    let alive = true;
    const query = childId ? `?childId=${encodeURIComponent(childId)}` : "";
    fetch(`/api/practice${query}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((json) => {
        if (alive) setLoaded({ childId, data: json as ReportPayload });
      })
      .catch(() => {
        // stays on the loading skeleton, as before
      });
    return () => {
      alive = false;
    };
  }, [childId]);

  if (!data) {
    return <div className="h-64 rounded-3xl bg-[#F2EADB] animate-pulse" />;
  }

  const { stats, weakWords } = data;

  return (
    <div className="space-y-6">
      {activeChild?.id && (
        <Link
          href={`/report?childId=${encodeURIComponent(activeChild.id)}`}
          className="tactile-card tactile-card-interactive rounded-2xl p-4 flex items-center justify-between gap-3"
        >
          <span className="flex items-center gap-2.5">
            <span className="w-10 h-10 rounded-xl bg-[#2457A7] text-[#FFFDF9] flex items-center justify-center">
              <FileBarChart className="w-5 h-5" />
            </span>
            <span>
              <span className="block font-extrabold text-[#1F242B]">التقرير الأسبوعي</span>
              <span className="block text-xs text-[#5C6370]">آخر ٧ أيام مقارنة بالأسبوع السابق • قابل للطباعة</span>
            </span>
          </span>
          <span className="text-sm font-bold text-[#2457A7]">عرض ←</span>
        </Link>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="tactile-card rounded-2xl p-4">
          <div className="flex items-center gap-2 text-xs font-bold text-[#5C6370]">
            <Star className="w-4 h-4 text-[#E6A817] fill-[#E6A817]" />
            <span>مجموع النجوم</span>
          </div>
          <div className="text-2xl font-extrabold text-[#1F242B] mt-1">{stats.totalStars}</div>
        </div>

        <div className="tactile-card rounded-2xl p-4">
          <div className="flex items-center gap-2 text-xs font-bold text-[#5C6370]">
            <Award className="w-4 h-4 text-[#146B5E]" />
            <span>كلمات متقنة</span>
          </div>
          <div className="text-2xl font-extrabold text-[#146B5E] mt-1">
            {stats.masteredWords} / {stats.totalWords}
          </div>
        </div>

        <div className="tactile-card rounded-2xl p-4">
          <div className="flex items-center gap-2 text-xs font-bold text-[#5C6370]">
            <Flame className="w-4 h-4 text-[#C44A20]" />
            <span>أيام الاستمرار</span>
          </div>
          <div className="text-2xl font-extrabold text-[#C44A20] mt-1">{stats.streakDays} يوم</div>
        </div>

        <div className="tactile-card rounded-2xl p-4">
          <div className="flex items-center gap-2 text-xs font-bold text-[#5C6370]">
            <History className="w-4 h-4 text-[#2457A7]" />
            <span>جلسات المذاكرة</span>
          </div>
          <div className="text-2xl font-extrabold text-[#2457A7] mt-1">{stats.totalSessions}</div>
        </div>
      </div>

      {/* XP, streak, badges (read-only for the parent) + daily goal */}
      {activeChild?.id && (
        <div className="space-y-3">
          <GamificationPanel childId={activeChild.id} compact celebrate={false} />
          <DailyGoalEditor childId={activeChild.id} />
        </div>
      )}

      <TimesTablesReport />

      {activeChild?.id && <VerifyReport childId={activeChild.id} />}

      {/* Subject Accuracy */}
      {stats.subjectAccuracy.length > 0 && (
        <div className="tactile-card rounded-3xl p-5 sm:p-6 space-y-4">
          <h3 className="text-lg font-extrabold text-[#1F242B] flex items-center gap-2"><BarChart3 className="w-5 h-5 text-[#2457A7]" aria-hidden="true" /> الأداء حسب المادة</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {stats.subjectAccuracy.map((row) => {
              const meta = SUBJECT_META[row.subject_type] || SUBJECT_META.other;
              const pct =
                row.total_possible > 0
                  ? Math.round((row.total_score / row.total_possible) * 100)
                  : 0;
              return (
                <div key={row.subject_type} className="p-3.5 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] space-y-2">
                  <div className="flex items-center justify-between text-sm font-bold">
                    <span className={meta.textColor}>{meta.label}</span>
                    <span className="text-[#1F242B]">
                      {pct}% ({row.sessions_count} جلسة)
                    </span>
                  </div>
                  <div className="h-2.5 rounded-full bg-[#F2EADB] overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${pct}%`, backgroundColor: meta.color }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Weak Words Table */}
      <div className="tactile-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-extrabold text-[#1F242B] flex items-center gap-2">
            <TrendingDown className="w-5 h-5 text-[#C44A20]" />
            <span>أكثر الكلمات احتياجاً للمراجعة ({weakWords.length})</span>
          </h3>
        </div>

        {weakWords.length === 0 ? (
          <p className="text-sm text-[#5C6370]">لا توجد كلمات ضعيفة حالياً.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-right">
              <thead>
                <tr className="border-b border-[#E4D9C8] text-xs text-[#5C6370]">
                  <th className="py-2.5 px-2">الكلمة</th>
                  <th className="py-2.5 px-2">المعنى</th>
                  <th className="py-2.5 px-2">صح / خطأ</th>
                  <th className="py-2.5 px-2">الإتقان</th>
                  <th className="py-2.5 px-2">نطق</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4D9C8]/60">
                {weakWords.slice(0, 15).map((w) => (
                  <tr key={w.id}>
                    <td className="py-2.5 px-2 font-english font-bold text-[#1F242B]" dir="ltr">
                      {w.emoji} {w.word}
                    </td>
                    <td className="py-2.5 px-2 font-semibold">{w.meaning_ar}</td>
                    <td className="py-2.5 px-2 text-xs">
                      <span className="text-[#146B5E] font-bold">{w.correct_count}</span> /{" "}
                      <span className="text-[#C93B3B] font-bold">{w.wrong_count}</span>
                    </td>
                    <td className="py-2.5 px-2 text-xs font-bold">{w.mastery_level}/5</td>
                    <td className="py-2.5 px-2">
                      <button
                        type="button"
                        onClick={() => speakEnglish(w.word, { accent: settings.ttsAccent })}
                        className="w-8 h-8 rounded-lg bg-[#2457A7]/10 text-[#2457A7] flex items-center justify-center cursor-pointer"
                        aria-label={`نطق ${w.word}`}
                      >
                        <Volume2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Recent Sessions */}
      <div className="tactile-card rounded-3xl p-5 sm:p-6 space-y-3">
        <h3 className="text-lg font-extrabold text-[#1F242B] flex items-center gap-2"><History className="w-5 h-5 text-[#146B5E]" aria-hidden="true" /> آخر جلسات المذاكرة</h3>
        {stats.recentSessions.length === 0 ? (
          <p className="text-sm text-[#5C6370]">لم يكمل الطفل أي جلسة تدريب بعد.</p>
        ) : (
          <div className="space-y-2">
            {stats.recentSessions.map((ses) => (
              <div
                key={ses.id}
                className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] text-sm"
              >
                <div>
                  <span className="font-bold text-[#1F242B]">
                    {MODE_NAMES[ses.mode] || ses.mode}
                  </span>
                  {ses.folder_name && (
                    <span className="text-xs text-[#5C6370] mr-2">• {ses.folder_name}</span>
                  )}
                </div>
                <div className="flex items-center gap-3 text-xs font-bold">
                  <span className="text-[#146B5E]">
                    {ses.score} / {ses.total}
                  </span>
                  <span className="text-[#9A6B16]">+{ses.stars_earned} ⭐</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
