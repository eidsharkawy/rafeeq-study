"use client";

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Heart, Sparkles, Star, Swords } from "lucide-react";
import { useApp } from "../AppProvider";
import { RafiqAvatar } from "./RafiqAvatar";
import { NewBadge } from "../NewBadge";
import { playFeedbackSound } from "@/lib/tts";
import {
  RAFIQ_MAX_HP,
  applyBattleAnswer,
  initialBattle,
  villainForTotal,
  type BattleState,
  type VillainTier,
} from "@/lib/battle-core";

/** بصمة قصيرة ثابتة لمفتاح المجموعة (نفس الأسئلة = نفس البصمة). */
function hashSetKey(setKey: string): string {
  let h = 5381;
  for (let i = 0; i < setKey.length; i++) h = ((h << 5) + h + setKey.charCodeAt(i)) >>> 0;
  const prefix = setKey.split(":")[0].replace(/[^a-zA-Z0-9-]/g, "").slice(0, 24);
  return `${prefix}:${h.toString(36)}`;
}

interface BattleContextValue {
  reportAnswer: (correct: boolean, questionKey: string) => void;
}

const BattleContext = createContext<BattleContextValue | null>(null);

/** ChoiceQuestion يبلّغ المعركة عند ظهور نتيجة إجابة (لو فيه معركة شغالة). */
export function useBattleReporter() {
  return useContext(BattleContext);
}

/**
 * مكوّن صغير لصفحات الأسئلة اللي مش بتستخدم ChoiceQuestion:
 * يبلّغ المعركة مرة واحدة لكل سؤال عند تأكيد الإجابة.
 */
export function BattleReporter({
  active,
  correct,
  questionKey,
}: {
  active: boolean;
  correct: boolean;
  questionKey: string;
}) {
  const battle = useBattleReporter();
  useEffect(() => {
    if (active && battle) battle.reportAnswer(correct, questionKey);
  }, [active, correct, questionKey, battle]);
  return null;
}

/** الشرير مرسوم SVG بنفس أسلوب البرنامج، ويكبر ويتغير مع المستوى. */
function VillainArt({ villain, dizzy, dead }: { villain: VillainTier; dizzy: boolean; dead: boolean }) {
  const t = villain.tier;
  return (
    <svg viewBox="0 0 200 200" className="block h-full w-full" aria-hidden="true" focusable={false}>
      {/* قرون تكبر مع المستوى */}
      <path d={`M52 62 Q${38 - t * 3} ${34 - t * 4} ${30 - t * 2} ${12 - t * 2} Q52 22 66 44 Z`} fill={villain.dark} />
      <path d={`M148 62 Q${162 + t * 3} ${34 - t * 4} ${170 + t * 2} ${12 - t * 2} Q148 22 134 44 Z`} fill={villain.dark} />
      {t >= 4 && (
        <g>
          <path d="M62 34 L58 8 L84 26 L100 4 L116 26 L142 8 L138 34 Q100 44 62 34 Z" fill="#F2B705" stroke="#D99A06" strokeWidth="3" strokeLinejoin="round" />
          <circle cx="100" cy="26" r="6" fill="#C93B3B" />
        </g>
      )}
      {/* الجسم */}
      <path d="M100 38 Q158 38 162 104 Q164 158 132 176 Q100 190 68 176 Q36 158 38 104 Q42 38 100 38 Z" fill={villain.color} />
      <path d="M100 38 Q158 38 162 104 Q164 158 132 176 Q116 183 100 183 Q150 150 148 100 Q146 52 100 38 Z" fill={villain.dark} opacity="0.35" />
      {/* بطن */}
      <ellipse cx="100" cy="148" rx="34" ry="26" fill="#FFF3D6" opacity="0.85" />
      {/* دراعات بمخالب */}
      <path d="M42 116 Q14 126 10 150" stroke={villain.dark} strokeWidth="15" fill="none" strokeLinecap="round" />
      <path d="M158 116 Q186 126 190 150" stroke={villain.dark} strokeWidth="15" fill="none" strokeLinecap="round" />
      <path d="M4 152 l-3 12 M12 154 l1 12 M20 152 l5 11" stroke="#FFF3D6" strokeWidth="4" strokeLinecap="round" />
      <path d="M180 152 l-5 11 M188 154 l-1 12 M196 152 l3 12" stroke="#FFF3D6" strokeWidth="4" strokeLinecap="round" />
      {/* عيون شريرة / دايخة */}
      {dizzy || dead ? (
        <g stroke="#1F242B" strokeWidth="6" strokeLinecap="round">
          <path d="M58 82 l18 18 M76 82 L58 100" />
          <path d="M124 82 l18 18 M142 82 l-18 18" />
        </g>
      ) : (
        <g>
          <path d="M52 74 L84 88 M148 74 L116 88" stroke="#1F242B" strokeWidth="7" strokeLinecap="round" />
          <circle cx="68" cy="98" r="11" fill="#FFFDF9" />
          <circle cx="132" cy="98" r="11" fill="#FFFDF9" />
          <circle cx="71" cy="100" r="5.5" fill="#1F242B" />
          <circle cx="129" cy="100" r="5.5" fill="#1F242B" />
        </g>
      )}
      {/* بُق بأنياب */}
      <path d="M66 128 Q100 146 134 128 Q128 152 100 154 Q72 152 66 128 Z" fill="#5E1F1F" />
      <path d="M76 133 l6 14 l7 -12 M111 135 l7 12 l6 -14" fill="#FFFDF9" />
      {/* رجلين */}
      <ellipse cx="70" cy="186" rx="20" ry="9" fill={villain.dark} />
      <ellipse cx="130" cy="186" rx="20" ry="9" fill={villain.dark} />
    </svg>
  );
}

/** عصاية رفيق المرسومة — بتتحرك معاه وتلف وقت الضربة. */
function StickArt({ swinging }: { swinging: boolean }) {
  return (
    <svg
      viewBox="0 0 60 120"
      aria-hidden="true"
      focusable={false}
      className={`pointer-events-none absolute select-none ${swinging ? "battle-stick-swing" : ""}`}
      style={{ width: "42%", left: "-16%", top: "-6%", transform: swinging ? undefined : "rotate(24deg)", transformOrigin: "85% 90%", zIndex: 60 }}
    >
      <path d="M50 112 Q30 62 16 18" stroke="#8A5A2B" strokeWidth="9" fill="none" strokeLinecap="round" />
      <path d="M50 112 Q30 62 16 18" stroke="#B07A3F" strokeWidth="4" fill="none" strokeLinecap="round" />
      <circle cx="15" cy="15" r="13" fill="#8A5A2B" />
      <circle cx="11" cy="11" r="5" fill="#B07A3F" />
    </svg>
  );
}

function HpBar({ label, hp, max, color }: { label: string; hp: number; max: number; color: string }) {
  const pct = Math.max(0, Math.min(100, Math.round((hp / max) * 100)));
  return (
    <div className="min-w-0 flex-1">
      <div className="mb-1 flex items-center justify-between gap-2 text-[12px] font-extrabold text-[#1F242B] sm:text-[13px]">
        <span className="truncate">{label}</span>
        <span className="inline-flex shrink-0 items-center gap-1 text-[#5C6370]">
          <Heart className="h-3.5 w-3.5 text-[#C93B3B]" fill="#C93B3B" aria-hidden="true" />
          {hp}/{max}
        </span>
      </div>
      <div
        className="h-[12px] overflow-hidden rounded-full border border-[#E4D9C8] bg-[#F2EADB]"
        role="progressbar"
        aria-label={`دم ${label}`}
        aria-valuenow={hp}
        aria-valuemin={0}
        aria-valuemax={max}
      >
        <div className="h-full rounded-full transition-all duration-500" style={{ width: `${pct}%`, background: color }} />
      </div>
    </div>
  );
}

/**
 * «معركة رفيق والشرير»: ساحة صغيرة فوق مجموعة الأسئلة.
 * صح = رفيق يضرب الشرير بالعصاية على راسه، غلط = الشرير يضرب رفيق.
 * الشرير يموت قبل نهاية الأسئلة = مكافأة XP مرة واحدة لكل مجموعة.
 * دم رفيق يخلص = يقوم تاني ويكمل، مفيش خسارة.
 * ولي الأمر يقدر يقفلها من الإعدادات، والصوت يحترم كتم الصوت الحالي.
 */
export function BattleProvider({
  total,
  setKey,
  lastResult,
  children,
}: {
  /** عدد أسئلة المجموعة (أو المتبقي منها عند الاستكمال) */
  total: number;
  /** مفتاح ثابت لنفس المجموعة حتى لا تتكرر المكافأة مع إعادة التحميل */
  setKey: string;
  /** آخر إجابة مؤكدة من الصفحة (بديل عن تبليغ ChoiceQuestion) */
  lastResult?: { key: string; correct: boolean } | null;
  children?: React.ReactNode;
}) {
  const { settings, soundMuted, character } = useApp();
  const initialTotal = useRef(total);
  const villain = villainForTotal(initialTotal.current);
  const [state, setState] = useState<BattleState>(() => initialBattle(initialTotal.current));
  const [anim, setAnim] = useState<{ key: number; kind: "rafiq-hit" | "villain-hit" } | null>(null);
  const [reward, setReward] = useState<{ xp: number; already: boolean } | null>(null);
  const answeredRef = useRef<Set<string>>(new Set());
  const claimedRef = useRef(false);
  const heroName = character === "girl" ? "رفيقة" : "رفيق";

  const reportAnswer = useCallback(
    (correct: boolean, questionKey: string) => {
      if (answeredRef.current.has(questionKey)) return;
      answeredRef.current.add(questionKey);
      setState((prev) => {
        if (prev.won) return prev;
        const next = applyBattleAnswer(prev, correct, villain);
        if (next.won && !claimedRef.current) {
          claimedRef.current = true;
          fetch("/api/learn/battle", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ setKey: hashSetKey(setKey), tier: villain.tier }),
          })
            .then((r) => (r.ok ? r.json() : null))
            .then((j) => {
              if (j) setReward({ xp: Number(j.xp || 0), already: Boolean(j.already) });
            })
            .catch(() => undefined);
        }
        return next;
      });
      setAnim((a) => ({ key: (a?.key ?? 0) + 1, kind: correct ? "rafiq-hit" : "villain-hit" }));
      // صوت ضربة خفيف فوق صوت الصح/الغلط المعتاد، ويحترم كتم الصوت.
      window.setTimeout(() => playFeedbackSound("tap", !soundMuted), 180);
    },
    [setKey, villain, soundMuted]
  );

  useEffect(() => {
    if (lastResult) reportAnswer(lastResult.correct, lastResult.key);
  }, [lastResult, reportAnswer]);

  useEffect(() => {
    if (!anim) return;
    const t = window.setTimeout(() => setAnim(null), 850);
    return () => window.clearTimeout(t);
  }, [anim]);

  if (!settings.battleEnabled || initialTotal.current < 2) return <>{children}</>;

  const rafiqAnim = anim?.kind === "rafiq-hit" ? "battle-lunge" : anim?.kind === "villain-hit" ? "battle-hit" : "";
  const villainAnim = state.won
    ? "battle-fall"
    : anim?.kind === "villain-hit"
      ? "battle-villain-lunge"
      : anim?.kind === "rafiq-hit"
        ? "battle-hit"
        : "";

  return (
    <BattleContext.Provider value={{ reportAnswer }}>
      <section
        aria-label={`معركة ${heroName} والشرير`}
        data-testid="battle-arena"
        className="tactile-card no-print mb-4 overflow-hidden rounded-3xl px-4 pb-3 pt-3 sm:px-5"
      >
        <div className="mb-2 flex items-center gap-2">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#C44A20]/12 text-[#C44A20]">
            <Swords className="h-4.5 w-4.5" aria-hidden="true" />
          </span>
          <h2 className="text-sm font-extrabold text-[#1F242B] sm:text-base">
            معركة {heroName} و{villain.name}
          </h2>
          <NewBadge featureId="battle" />
          <span className="ms-auto hidden text-xs font-bold text-[#5C6370] sm:block">
            جاوب صح عشان {heroName} يضرب الشرير بالعصاية
          </span>
        </div>

        <div className="flex items-end gap-3 sm:gap-5">
          <div className="w-[38%] max-w-[150px] shrink-0">
            <HpBar label={heroName} hp={state.rafiqHp} max={RAFIQ_MAX_HP} color="#146B5E" />
          </div>
          <div className="flex-1" />
          <div className="w-[38%] max-w-[150px] shrink-0">
            <HpBar label={villain.name} hp={state.villainHp} max={state.villainMaxHp} color="#C93B3B" />
          </div>
        </div>

        <div className="relative mt-1 flex items-end justify-between px-2 sm:px-8" aria-hidden="true">
          {/* رفيق/رفيقة بالشخصية والإكسسوارات، والعصاية بتتحرك معاه */}
          <div key={`r-${anim?.key ?? 0}`} className={`relative w-[92px] sm:w-[118px] ${rafiqAnim}`}>
            <RafiqAvatar mood={state.won || anim?.kind === "rafiq-hit" ? "happy" : anim?.kind === "villain-hit" ? "sad" : "thinking"} className="w-full" showChild />
            <StickArt swinging={anim?.kind === "rafiq-hit"} />
          </div>

          <div className="pb-6 text-center">
            {state.won ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#146B5E]/12 px-3 py-1.5 text-sm font-extrabold text-[#146B5E]">
                <Sparkles className="h-4 w-4" /> كسبت المعركة يا بطل!
                {reward && reward.xp > 0 ? (
                  <span className="inline-flex items-center gap-0.5">
                    +{reward.xp} <Star className="h-4 w-4 text-[#E6A817]" fill="#E6A817" /> XP
                  </span>
                ) : reward?.already ? (
                  <span className="text-xs">(مكافأة المجموعة دي اتاخدت قبل كده)</span>
                ) : null}
              </span>
            ) : state.revives > 0 && anim?.kind === "villain-hit" ? (
              <span className="text-sm font-extrabold text-[#2457A7]">{heroName} قام تاني! كمّل يا بطل</span>
            ) : (
              <span className="text-xs font-bold text-[#5C6370]">ضد</span>
            )}
          </div>

          {/* الشرير */}
          <div key={`v-${anim?.key ?? 0}`} className={`relative ${villain.tier >= 3 ? "w-[104px] sm:w-[132px]" : "w-[92px] sm:w-[118px]"} ${villainAnim}`}>
            {anim?.kind === "rafiq-hit" && !state.won && (
              <span className="battle-dizzy absolute -top-3 left-1/2 z-10 flex -translate-x-1/2 gap-1">
                <Star className="h-5 w-5 text-[#E6A817]" fill="#E6A817" />
                <Star className="h-4 w-4 text-[#E6A817]" fill="#E6A817" />
                <Star className="h-5 w-5 text-[#E6A817]" fill="#E6A817" />
              </span>
            )}
            <VillainArt villain={villain} dizzy={anim?.kind === "rafiq-hit"} dead={state.won} />
          </div>
        </div>
      </section>
      {children}
    </BattleContext.Provider>
  );
}
