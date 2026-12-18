"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Play, Sparkles, VolumeX, X } from "lucide-react";
import { useApp } from "../AppProvider";
import { stopKgAudio } from "@/lib/kg-audio";
import {
  computeStars,
  kgArithmeticHref,
  makeKgArithmeticRounds,
  makeRounds,
  type KgActivityKind,
  type KgBuildWordRound,
  type KgCountTapRound,
  type KgListenTapRound,
  type KgMatchRound,
  type KgMathQuizRound,
  type KgMemoryRound,
  type KgPictureQuizRound,
  type KgTraceRound,
  type KgUnit,
} from "@/lib/kg-engine";
import { KgStars } from "./KgStars";
import { BattleProvider } from "../learn/BattleArena";
import { KgArcadeGames, type KgArcadeKind } from "./KgArcadeGames";

const KgTraceActivity = dynamic(
  () => import("./KgTraceActivity").then((m) => m.KgTraceActivity),
  { ssr: false }
);
const KgListenTapActivity = dynamic(
  () => import("./KgListenTapActivity").then((m) => m.KgListenTapActivity),
  { ssr: false }
);
const KgPictureQuizActivity = dynamic(
  () => import("./KgPictureQuizActivity").then((m) => m.KgPictureQuizActivity),
  { ssr: false }
);
const KgMathQuizActivity = dynamic(
  () => import("./KgMathQuizActivity").then((m) => m.KgMathQuizActivity),
  { ssr: false }
);
const KgMatchActivity = dynamic(
  () => import("./KgMatchActivity").then((m) => m.KgMatchActivity),
  { ssr: false }
);
const KgCountActivity = dynamic(
  () => import("./KgCountActivity").then((m) => m.KgCountActivity),
  { ssr: false }
);
const KgBuildWordActivity = dynamic(
  () => import("./KgBuildWordActivity").then((m) => m.KgBuildWordActivity),
  { ssr: false }
);
const KgMemoryActivity = dynamic(
  () => import("./KgMemoryActivity").then((m) => m.KgMemoryActivity),
  { ssr: false }
);
const KgCelebrate = dynamic(
  () => import("./KgCelebrate").then((m) => m.KgCelebrate),
  { ssr: false }
);

const ACTIVITY_LABELS: Record<KgActivityKind, { label: string; emoji: string }> = {
  trace: { label: "تتبع واكتب", emoji: "✏️" },
  listen_tap: { label: "اسمع واختار", emoji: "🔊" },
  harakat_tap: { label: "الحركات", emoji: "🎶" },
  first_letter: { label: "أول حرف", emoji: "🔤" },
  picture_quiz: { label: "اختيارات بالصور", emoji: "🖼️" },
  math_quiz: { label: "تمارين الرياضيات", emoji: "🧮" },
  match: { label: "وصّل", emoji: "🧩" },
  count_tap: { label: "عدّ", emoji: "🔢" },
  build_word: { label: "كوّن الكلمة", emoji: "🧱" },
  memory: { label: "لعبة الذاكرة", emoji: "🃏" },
};

interface ActivityProgress {
  activity: KgActivityKind;
  stars: number;
  plays: number;
  best_mistakes: number | null;
  completed: boolean;
}

interface UnitPayload {
  unit: KgUnit;
  neighbors: KgUnit[];
  progress: Record<string, ActivityProgress>;
  unitCompleted: boolean;
  nextUnitId: string | null;
  isStudent: boolean;
  isPreview: boolean;
}

export function KgUnitRunner({ unitId }: { unitId: string }) {
  const router = useRouter();
  const { activeChild, settings, soundMuted, refreshState } = useApp();

  const [payload, setPayload] = useState<UnitPayload | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "notfound" | "error">("loading");
  const [stage, setStage] = useState<"intro" | "playing" | "celebrate">("intro");
  const [activeActivity, setActiveActivity] = useState<KgActivityKind>("listen_tap");
  const [playNonce, setPlayNonce] = useState(1);
  const [arabicVoiceAvailable, setArabicVoiceAvailable] = useState(true);
  const [noVoiceDismissed, setNoVoiceDismissed] = useState(false);
  const [showNoVoiceBanner, setShowNoVoiceBanner] = useState(false);
  const [arcade, setArcade] = useState<KgArcadeKind | null>(null);
  const [arithmeticPractice, setArithmeticPractice] = useState(false);
  const battleSeqRef = React.useRef(0);
  const [lastBattle, setLastBattle] = useState<{ key: string; correct: boolean } | null>(null);
  const handleKgAnswer = useCallback((correct: boolean) => {
    battleSeqRef.current += 1;
    setLastBattle({ key: `kg:${battleSeqRef.current}`, correct });
  }, []);

  const [celebrateInfo, setCelebrateInfo] = useState<{
    stars: number;
    xp: number;
    bonusXp: number;
    unitCompleted: boolean;
  } | null>(null);

  useEffect(() => () => stopKgAudio(), []);

  const [prevUnitId, setPrevUnitId] = useState(unitId);
  if (prevUnitId !== unitId) {
    setPrevUnitId(unitId);
    setStatus("loading");
    setStage("intro");
    setArithmeticPractice(false);
    setArcade(null);
    setCelebrateInfo(null);
  }

  useEffect(() => {
    let alive = true;

    fetch(`/api/kg/${encodeURIComponent(unitId)}`, { cache: "no-store" })
      .then(async (r) => {
        if (r.status === 404) {
          if (alive) setStatus("notfound");
          return null;
        }
        if (!r.ok) {
          if (alive) setStatus("error");
          return null;
        }
        return (await r.json()) as UnitPayload;
      })
      .then((json) => {
        if (!alive || !json) return;
        setPayload(json);
        const firstIncomplete = json.unit.activities.find((a) => !json.progress[a]?.completed);
        setActiveActivity(firstIncomplete || json.unit.activities[0] || "listen_tap");
        setStatus("ready");
        // Deep link from home / KG map: open picture addition/subtraction at once.
        if (
          json.unit.track === "math_book" &&
          new URLSearchParams(window.location.search).get("practice") === "arithmetic"
        ) {
          setArcade(null);
          setArithmeticPractice(true);
          setActiveActivity("math_quiz");
          setPlayNonce((n) => n + 1);
          setStage("playing");
        }
      })
      .catch(() => {
        if (alive) setStatus("error");
      });

    return () => {
      alive = false;
      stopKgAudio();
    };
  }, [unitId]);

  const handleNoArabicVoice = useCallback(() => {
    setArabicVoiceAvailable(false);
    setShowNoVoiceBanner(true);
  }, []);

  const unit = payload?.unit;
  const seed = `${activeChild?.id || "guest"}:${unit?.id || unitId}:${activeActivity}:${playNonce}`;

  const rounds = useMemo(() => {
    if (!unit) return [];
    if (arithmeticPractice) return makeKgArithmeticRounds(unit.library_id, seed);
    return makeRounds(unit, activeActivity, { seed, neighbors: payload?.neighbors });
  }, [unit, activeActivity, seed, payload?.neighbors, arithmeticPractice]);

  const arcadeListenRounds = useMemo(() => {
    if (!unit || !arcade) return [];
    return makeRounds(unit, "listen_tap", { seed: `${seed}:arcade`, neighbors: payload?.neighbors }) as KgListenTapRound[];
  }, [unit, arcade, seed, payload?.neighbors]);
  const arcadePictureRounds = useMemo(() => {
    if (!unit || !arcade) return [];
    return makeRounds(unit, "picture_quiz", { seed: `${seed}:arcade`, neighbors: payload?.neighbors }) as KgPictureQuizRound[];
  }, [unit, arcade, seed, payload?.neighbors]);

  const startActivity = (act: KgActivityKind) => {
    stopKgAudio();
    setArcade(null);
    setArithmeticPractice(false);
    setLastBattle(null);
    setActiveActivity(act);
    setPlayNonce((n) => n + 1);
    setCelebrateInfo(null);
    setStage("playing");
  };

  const handleActivityComplete = useCallback(
    async (mistakes: number) => {
      if (!payload || !unit) return;
      stopKgAudio();

      if (payload.isPreview) {
        setCelebrateInfo({
          stars: computeStars(mistakes),
          xp: 0,
          bonusXp: 0,
          unitCompleted: false,
        });
        setStage("celebrate");
        return;
      }

      try {
        const res = await fetch(`/api/kg/${encodeURIComponent(unit.id)}/progress`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ activity: activeActivity, mistakes }),
        });
        const data = (await res.json().catch(() => null)) as {
          stars?: number;
          xp?: number;
          bonusXp?: number;
          unitCompleted?: boolean;
          bestStars?: number;
          plays?: number;
        } | null;

        if (res.ok && data) {
          setPayload((prev) => {
            if (!prev) return prev;
            const prevAct = prev.progress[activeActivity];
            return {
              ...prev,
              unitCompleted: Boolean(data.unitCompleted),
              progress: {
                ...prev.progress,
                [activeActivity]: {
                  activity: activeActivity,
                  stars: data.bestStars ?? Math.max(prevAct?.stars ?? 0, data.stars ?? 1),
                  plays: data.plays ?? (prevAct?.plays ?? 0) + 1,
                  best_mistakes: prevAct?.best_mistakes ?? mistakes,
                  completed: true,
                },
              },
            };
          });
          setCelebrateInfo({
            stars: data.stars ?? computeStars(mistakes),
            xp: data.xp ?? 0,
            bonusXp: data.bonusXp ?? 0,
            unitCompleted: Boolean(data.unitCompleted),
          });
          void refreshState();
        } else {
          setCelebrateInfo({
            stars: computeStars(mistakes),
            xp: 0,
            bonusXp: 0,
            unitCompleted: false,
          });
        }
      } catch {
        setCelebrateInfo({
          stars: computeStars(mistakes),
          xp: 0,
          bonusXp: 0,
          unitCompleted: false,
        });
      }
      setStage("celebrate");
    },
    [payload, unit, activeActivity, refreshState]
  );

  if (status === "loading") {
    return (
      <div className="tactile-card rounded-3xl p-8 text-center text-base font-extrabold text-[#5C6370]">
        جاري تجهيز الرحلة... 🦉
      </div>
    );
  }

  if (status === "notfound" || status === "error" || !payload || !unit) {
    return (
      <div className="tactile-card rounded-3xl p-8 text-center space-y-4">
        <div className="text-5xl">🦉</div>
        <h1 className="text-xl font-extrabold text-[#1F242B]">
          {status === "notfound" ? "غير موجود" : "تعذر تحميل الوحدة"}
        </h1>
        <Link
          href="/"
          className="tactile-btn tactile-btn-soft inline-flex items-center gap-2 px-5 py-3 rounded-2xl text-sm font-extrabold"
        >
          <ArrowRight className="w-4 h-4" />
          <span>رجوع للرئيسية</span>
        </Link>
      </div>
    );
  }

  const isKg1 = unit.library_id === "lib:kg1";
  const currentActIdx = unit.activities.indexOf(activeActivity);
  const nextActivity =
    currentActIdx >= 0 && currentActIdx + 1 < unit.activities.length
      ? unit.activities[currentActIdx + 1]
      : null;
  const backHref = payload.isPreview ? `/kg?library=${unit.library_id}` : "/kg";

  return (
    <div className={stage === "playing" ? "rafiq-qfit rafiq-kgfit max-w-3xl mx-auto w-full" : "max-w-3xl mx-auto space-y-5"}>
      {/* Top Bar */}
      <div className="rafiq-kg-topbar flex flex-nowrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="text-3xl leading-none">{unit.icon}</span>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-extrabold text-[#1F242B] truncate">
              {unit.title}
            </h1>
            <p className="rafiq-kg-subtitle text-xs font-bold text-[#5C6370] truncate">{unit.subtitle}</p>
          </div>
        </div>

        {/* Dot progress */}
        <div className="flex items-center gap-1.5" aria-label="تقدم الأنشطة">
          {unit.activities.map((act) => {
            const done = Boolean(payload.progress[act]?.completed);
            const active = stage !== "intro" && act === activeActivity;
            return (
              <span
                key={act}
                className={`h-3 rounded-full transition-all ${
                  active
                    ? "w-7 bg-[#C44A20]"
                    : done
                      ? "w-3 bg-[#146B5E]"
                      : "w-3 bg-[#E4D9C8]"
                }`}
              />
            );
          })}
        </div>
      </div>

      {/* Preview banner */}
      {payload.isPreview && (
        <div className="rounded-2xl px-4 py-2.5 bg-[#2457A7]/10 border border-[#2457A7]/25 text-xs sm:text-sm font-extrabold text-[#2457A7] text-center">
          معاينة — لا يتم تسجيل التقدم
        </div>
      )}

      {/* Missing Arabic Voice dismissible notice (shown once) */}
      {showNoVoiceBanner && !noVoiceDismissed && (
        <div className="rounded-2xl px-4 py-2.5 bg-[#E6A817]/15 border border-[#E6A817]/40 flex items-center justify-between gap-3 text-xs sm:text-sm font-bold text-[#6E4900]">
          <span className="inline-flex items-center gap-2">
            <VolumeX className="w-4 h-4 shrink-0" />
            <span>🔇 الصوت العربي غير متاح على الجهاز — كل الألعاب شغالة بالكلمات والصور!</span>
          </span>
          <button
            type="button"
            onClick={() => setNoVoiceDismissed(true)}
            aria-label="إغلاق التنبيه"
            className="p-1 rounded-lg hover:bg-[#E6A817]/20 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Intro stage */}
      {stage === "intro" && (
        <div className="tactile-card rounded-3xl p-6 sm:p-8 space-y-6 text-center bg-[#FFFDF9]">
          <div className="flex flex-col items-center gap-2">
            <div
              className="w-20 h-20 rounded-3xl flex items-center justify-center text-5xl border-2 border-[#E4D9C8]"
              style={{ backgroundColor: `${unit.color}18` }}
            >
              {unit.icon}
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-[#1F242B]">{unit.title}</h2>
            <p className="text-sm font-bold text-[#5C6370]">{unit.subtitle}</p>
          </div>

          <button
            type="button"
            onClick={() => startActivity(activeActivity)}
            className="tactile-btn tactile-btn-primary min-h-[68px] px-8 py-4 rounded-3xl text-lg sm:text-xl font-extrabold inline-flex items-center gap-3 cursor-pointer"
          >
            <Play className="w-6 h-6 fill-current" />
            <span>ابدأ الرحلة ▶</span>
          </button>

          {(unit.track === "math_book" || unit.track === "numbers") &&
            (unit.track === "math_book" ? (
              <button type="button" onClick={() => { stopKgAudio(); setArcade(null); setArithmeticPractice(true); setActiveActivity("math_quiz"); setLastBattle(null); setPlayNonce((n) => n + 1); setStage("playing"); }} className="tactile-card tactile-card-interactive w-full min-h-[88px] rounded-3xl p-4 flex flex-col items-center justify-center gap-1.5 cursor-pointer bg-[#2457A7]/10 border-2 border-[#2457A7]/40">
                <span className="text-3xl leading-none">➕➖</span>
                <span className="text-base sm:text-lg font-extrabold text-[#1F242B]">تدريب الجمع والطرح بالصور</span>
                <span className="text-xs font-bold text-[#5C6370]">مسائل كثيرة متدرجة: عدّ الصور واختر الإجابة</span>
              </button>
            ) : (
              <Link href={kgArithmeticHref(unit.library_id)} className="tactile-card tactile-card-interactive w-full min-h-[88px] rounded-3xl p-4 flex flex-col items-center justify-center gap-1.5 cursor-pointer bg-[#2457A7]/10 border-2 border-[#2457A7]/40">
                <span className="text-3xl leading-none">➕➖</span>
                <span className="text-base sm:text-lg font-extrabold text-[#1F242B]">تدريب الجمع والطرح بالصور</span>
                <span className="text-xs font-bold text-[#5C6370]">مسائل كثيرة متدرجة: عدّ الصور واختر الإجابة</span>
              </Link>
            ))}

          <div className="pt-2 border-t border-[#E4D9C8]/70 space-y-3">
            <p className="text-xs font-extrabold text-[#5C6370] flex items-center justify-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#E6A817]" />
              <span>أو اختار لعبة تلعبها على طول:</span>
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {unit.activities.map((act) => {
                const meta = ACTIVITY_LABELS[act];
                const prog = payload.progress[act];
                return (
                  <button
                    key={act}
                    type="button"
                    onClick={() => startActivity(act)}
                    className={`tactile-card tactile-card-interactive min-h-[88px] rounded-2xl p-3 flex flex-col items-center justify-center gap-1.5 cursor-pointer ${
                      prog?.completed ? "border-[#146B5E]/40 bg-[#146B5E]/5" : "bg-[#FAF6EE]"
                    }`}
                  >
                    <span className="text-2xl leading-none">{meta.emoji}</span>
                    <span className="text-xs sm:text-sm font-extrabold text-[#1F242B]">
                      {meta.label}
                    </span>
                    <KgStars stars={prog?.stars ?? 0} size="sm" />
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {stage === "intro" && (
        <div className="grid grid-cols-2 gap-3">
          <button type="button" onClick={() => { stopKgAudio(); setArcade("balloon"); setLastBattle(null); setPlayNonce((n) => n + 1); setStage("playing"); }} className="tactile-card tactile-card-interactive min-h-[88px] rounded-3xl p-4 flex flex-col items-center justify-center gap-1.5 cursor-pointer bg-[#C44A20]/8">
            <span className="text-3xl leading-none">🎈</span>
            <span className="text-sm sm:text-base font-extrabold text-[#1F242B]">صياد البالونات</span>
            <span className="text-xs font-bold text-[#5C6370]">اسمع الكلمة وفرقع البالونة الصح</span>
          </button>
          <button type="button" onClick={() => { stopKgAudio(); setArcade("race"); setLastBattle(null); setPlayNonce((n) => n + 1); setStage("playing"); }} className="tactile-card tactile-card-interactive min-h-[88px] rounded-3xl p-4 flex flex-col items-center justify-center gap-1.5 cursor-pointer bg-[#146B5E]/8">
            <span className="text-3xl leading-none">🏁</span>
            <span className="text-sm sm:text-base font-extrabold text-[#1F242B]">سباق رفيق</span>
            <span className="text-xs font-bold text-[#5C6370]">جاوب صح واسبق لخط النهاية</span>
          </button>
        </div>
      )}


      {/* Playing stage */}
      {stage === "playing" && (
        <div className="rafiq-kg-card rafiq-kg-playcard tactile-card rounded-3xl p-4 sm:p-6 bg-[#FFFDF9]">
          <div className="rafiq-kg-chips items-center gap-2 pb-2 border-b border-[#E4D9C8]/70">
            {unit.activities.map((act) => {
              const meta = ACTIVITY_LABELS[act];
              const active = act === activeActivity;
              const done = Boolean(payload.progress[act]?.completed);
              return (
                <button
                  key={act}
                  type="button"
                  onClick={() => startActivity(act)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                    active
                      ? "bg-[#1F242B] text-[#FFFDF9]"
                      : done
                        ? "bg-[#146B5E]/12 text-[#146B5E]"
                        : "bg-[#F2EADB] text-[#5C6370] hover:bg-[#E4D9C8]"
                  }`}
                >
                  <span>{meta.emoji}</span>
                  <span>{meta.label}</span>
                </button>
              );
            })}
          </div>

          <BattleProvider
            key={`${seed}:${arcade || activeActivity}`}
            total={Math.max(5, arcade ? Math.max(arcadeListenRounds.length, arcadePictureRounds.length) : rounds.length)}
            setKey={`kg:${unit.id}:${arcade || activeActivity}:${playNonce}`}
            lastResult={lastBattle}
          />

          <div className="rafiq-q-scroll">
          {arcade ? (
            <KgArcadeGames
              key={`${seed}-arcade-${arcade}`}
              kind={arcade}
              listenRounds={arcadeListenRounds}
              pictureRounds={arcadePictureRounds}
              soundMuted={soundMuted}
              ttsAccent={settings.ttsAccent}
              onNoArabicVoice={handleNoArabicVoice}
              onAnswer={handleKgAnswer}
              onComplete={handleActivityComplete}
            />
          ) : (<>
          {activeActivity === "trace" && (
            <KgTraceActivity
              key={`${seed}-trace`}
              rounds={rounds as KgTraceRound[]}
              soundMuted={soundMuted}
              ttsAccent={settings.ttsAccent}
              onNoArabicVoice={handleNoArabicVoice}
              onComplete={handleActivityComplete}
            />
          )}

          {(activeActivity === "listen_tap" ||
            activeActivity === "harakat_tap" ||
            activeActivity === "first_letter") && (
            <KgListenTapActivity
              key={`${seed}-${activeActivity}`}
              rounds={rounds as KgListenTapRound[]}
              isKg1={isKg1}
              arabicVoiceAvailable={arabicVoiceAvailable}
              soundMuted={soundMuted}
              ttsAccent={settings.ttsAccent}
              onNoArabicVoice={handleNoArabicVoice}
              onComplete={handleActivityComplete}
              onAnswer={handleKgAnswer}
            />
          )}

          {activeActivity === "picture_quiz" && (
            <KgPictureQuizActivity
              key={`${seed}-picture_quiz`}
              rounds={rounds as KgPictureQuizRound[]}
              isKg1={isKg1}
              soundMuted={soundMuted}
              ttsAccent={settings.ttsAccent}
              onNoArabicVoice={handleNoArabicVoice}
              onComplete={handleActivityComplete}
              onAnswer={handleKgAnswer}
            />
          )}

          {activeActivity === "math_quiz" && (
            <KgMathQuizActivity
              key={`${seed}-math_quiz`}
              rounds={rounds as KgMathQuizRound[]}
              isKg1={isKg1}
              soundMuted={soundMuted}
              onNoArabicVoice={handleNoArabicVoice}
              onComplete={handleActivityComplete}
              onAnswer={handleKgAnswer}
            />
          )}

          {activeActivity === "match" && (
            <KgMatchActivity
              key={`${seed}-match`}
              rounds={rounds as KgMatchRound[]}
              isKg1={isKg1}
              soundMuted={soundMuted}
              ttsAccent={settings.ttsAccent}
              onNoArabicVoice={handleNoArabicVoice}
              onComplete={handleActivityComplete}
              onAnswer={handleKgAnswer}
            />
          )}

          {activeActivity === "count_tap" && (
            <KgCountActivity
              key={`${seed}-count`}
              rounds={rounds as KgCountTapRound[]}
              isKg1={isKg1}
              soundMuted={soundMuted}
              onNoArabicVoice={handleNoArabicVoice}
              onComplete={handleActivityComplete}
              onAnswer={handleKgAnswer}
            />
          )}

          {activeActivity === "build_word" && (
            <KgBuildWordActivity
              key={`${seed}-build`}
              rounds={rounds as KgBuildWordRound[]}
              isKg1={isKg1}
              soundMuted={soundMuted}
              ttsAccent={settings.ttsAccent}
              onNoArabicVoice={handleNoArabicVoice}
              onComplete={handleActivityComplete}
              onAnswer={handleKgAnswer}
            />
          )}

          {activeActivity === "memory" && (
            <KgMemoryActivity
              key={`${seed}-memory`}
              rounds={rounds as KgMemoryRound[]}
              isKg1={isKg1}
              soundMuted={soundMuted}
              ttsAccent={settings.ttsAccent}
              onNoArabicVoice={handleNoArabicVoice}
              onComplete={handleActivityComplete}
              onAnswer={handleKgAnswer}
            />
          )}
          </>)}
          </div>
        </div>
      )}

      {/* Celebrate stage */}
      {stage === "celebrate" && celebrateInfo && (
        <KgCelebrate
          stars={celebrateInfo.stars}
          xp={celebrateInfo.xp}
          bonusXp={celebrateInfo.bonusXp}
          unitCompleted={celebrateInfo.unitCompleted}
          hasNextActivity={Boolean(nextActivity)}
          hasNextUnit={Boolean(payload.nextUnitId)}
          isPreview={payload.isPreview}
          soundMuted={soundMuted}
          onNextActivity={() => {
            if (nextActivity) startActivity(nextActivity);
          }}
          onNextUnit={() => {
            if (payload.nextUnitId) router.push(`/kg/${payload.nextUnitId}`);
          }}
          onReplay={() => {
            if (arithmeticPractice) {
              stopKgAudio();
              setArcade(null);
              setLastBattle(null);
              setPlayNonce((n) => n + 1);
              setCelebrateInfo(null);
              setStage("playing");
            } else {
              startActivity(activeActivity);
            }
          }}
          onBackToMap={() => router.push(backHref)}
        />
      )}
    </div>
  );
}
