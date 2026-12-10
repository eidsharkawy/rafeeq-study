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

/** مشرط الشرير مرسوم SVG بنفس أسلوب البرنامج، ويكبر ويتغير مع المستوى. */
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

/**
 * عصاية القتال + القبضة الماسكاها.
 *
 * وضعية القتال مبنية على رسمة «فرحان» (الدراع مرفوعة) معكوسة أفقياً
 * كحاوية واحدة (الشخصية + الإكسسوارات) عشان الدراع المرفوعة تبقى
 * ناحية مشرط الشرير. كف الإيد المرفوعة بعد العكس عند (15٪، 14٪) من
 * صندوق الشخصية في رسمة الولد والبنت معاً (اتقاست على الرسمة)،
 * فالعصاية مرسومة معدّية من نقطة القبضة دي بالظبط، وفوقها قبضة
 * مرسومة (صوابع ملفوفة) بتغطي الكف المفتوح — العصاية بتلف وقت
 * الضربة حوالين نقطة القبضة وتحت الصوابع، فالإيد ماسكاها فعلاً
 * في السكون وفي الضربة، مش عصاية طايرة جنب الشخصية.
 */
const GRIP = { x: 15, y: 15 };

const StickAndFist = React.forwardRef<SVGSVGElement>(function StickAndFist(_, stickRef) {
  return (
    <>
      {/* العصاية: بتلف حوالين القبضة وقت الضربة (WAAPI) */}
      <svg
        ref={stickRef}
        viewBox="0 0 100 107"
        preserveAspectRatio="none"
        aria-hidden="true"
        focusable={false}
        className="pointer-events-none absolute inset-0 h-full w-full select-none overflow-visible"
        style={{ transformOrigin: `${GRIP.x}% ${GRIP.y}%`, zIndex: 20 }}
      >
        <path d="M28 29 L-20 -20" stroke="#8A5A2B" strokeWidth="6.5" strokeLinecap="round" />
        <path d="M28 29 L-20 -20" stroke="#B07A3F" strokeWidth="2.6" strokeLinecap="round" />
        <circle cx="-22" cy="-22" r="9" fill="#8A5A2B" />
        <circle cx="-25" cy="-25" r="3.4" fill="#B07A3F" />
      </svg>
      {/* القبضة: صوابع ملفوفة فوق العصاية عند نقطة المسك */}
      <svg
        viewBox="0 0 100 107"
        preserveAspectRatio="none"
        aria-hidden="true"
        focusable={false}
        className="pointer-events-none absolute inset-0 h-full w-full select-none overflow-visible"
        style={{ zIndex: 30 }}
      >
        <g transform={`rotate(-45 ${GRIP.x} ${GRIP.y})`}>
          <ellipse cx={GRIP.x} cy={GRIP.y} rx="11" ry="9.5" fill="#E79A66" stroke="#C07444" strokeWidth="1.6" />
          <path
            d={`M${GRIP.x - 7} ${GRIP.y - 7} Q${GRIP.x - 6} ${GRIP.y} ${GRIP.x - 7} ${GRIP.y + 7} M${GRIP.x - 1} ${GRIP.y - 9} Q${GRIP.x} ${GRIP.y} ${GRIP.x - 1} ${GRIP.y + 9} M${GRIP.x + 5} ${GRIP.y - 7} Q${GRIP.x + 6} ${GRIP.y} ${GRIP.x + 5} ${GRIP.y + 7}`}
            stroke="#C07444"
            strokeWidth="1.6"
            fill="none"
            strokeLinecap="round"
          />
        </g>
        <ellipse
          cx={GRIP.x + 8}
          cy={GRIP.y + 7}
          rx="5"
          ry="3.4"
          transform={`rotate(-40 ${GRIP.x + 8} ${GRIP.y + 7})`}
          fill="#E79A66"
          stroke="#C07444"
          strokeWidth="1.4"
        />
      </svg>
    </>
  );
});

function HpBar({ label, hp, max, color }: { label: string; hp: number; max: number; color: string }) {
  const pct = Math.max(0, Math.min(100, Math.round((hp / max) * 100)));
  return (
    <div className="min-w-0 flex-1">
      <div className="mb-0.5 flex items-center justify-between gap-1 text-[11px] font-extrabold text-[#1F242B] sm:text-[12px]">
        {/* الاسم كامل دايماً، من غير قص */}
        <span className="whitespace-nowrap">{label}</span>
        <span className="inline-flex shrink-0 items-center gap-1 text-[#5C6370]">
          <Heart className="h-3 w-3 text-[#C93B3B]" fill="#C93B3B" aria-hidden="true" />
          {hp}/{max}
        </span>
      </div>
      <div
        className="h-[9px] overflow-hidden rounded-full border border-[#E4D9C8] bg-[#F2EADB]"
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

function DizzyStars() {
  return (
    <span className="battle-dizzy absolute -top-3 left-1/2 z-40 flex -translate-x-1/2 gap-0.5">
      <Star className="h-4 w-4 text-[#E6A817]" fill="#E6A817" />
      <Star className="h-3.5 w-3.5 text-[#E6A817]" fill="#E6A817" />
      <Star className="h-4 w-4 text-[#E6A817]" fill="#E6A817" />
    </span>
  );
}

/**
 * «معركة رفيق ومشرط الشرير»: شريط صغير ثابت فوق السؤال (مش ساحة كبيرة)
 * عشان السؤال والاختيارات وزرار التالي يبانوا من غير سكرول.
 * صح = رفيق يقرب ويضرب مشرط الشرير بالعصاية على راسه،
 * غلط = مشرط الشرير يقرب ويضرب رفيق. محدش بيختفي أو يقفز مكانه:
 * الحركات WAAPI على نفس العناصر من غير إعادة تركيب (key) للشخصيات.
 * مشرط الشرير يموت قبل نهاية الأسئلة = مكافأة XP مرة واحدة لكل مجموعة.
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
  const [fallen, setFallen] = useState(false);
  const answeredRef = useRef<Set<string>>(new Set());
  const claimedRef = useRef(false);
  const wonRef = useRef(false);
  const heroRef = useRef<HTMLDivElement>(null);
  const villainRef = useRef<HTMLDivElement>(null);
  const stickRef = useRef<SVGSVGElement>(null);
  const heroName = character === "girl" ? "رفيقة" : "رفيق";

  const reportAnswer = useCallback(
    (correct: boolean, questionKey: string) => {
      if (answeredRef.current.has(questionKey)) return;
      answeredRef.current.add(questionKey);
      // بعد الفوز مفيش ضرب تاني: الحالة ثابتة والمشهد ثابت.
      if (wonRef.current) return;
      setState((prev) => {
        if (prev.won) return prev;
        const next = applyBattleAnswer(prev, correct, villain);
        if (next.won) {
          wonRef.current = true;
          if (!claimedRef.current) {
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
        }
        return next;
      });
      setAnim((a) => ({ key: (a?.key ?? 0) + 1, kind: correct ? "rafiq-hit" : "villain-hit" }));
      // صوت ضربة خفيف فوق صوت الصح/الغلط المعتاد، ويحترم كتم الصوت.
      window.setTimeout(() => playFeedbackSound("tap", !soundMuted), 300);
    },
    [setKey, villain, soundMuted]
  );

  useEffect(() => {
    if (lastResult) reportAnswer(lastResult.correct, lastResult.key);
  }, [lastResult, reportAnswer]);

  useEffect(() => {
    if (!anim) return;
    const t = window.setTimeout(() => setAnim(null), 820);
    return () => window.clearTimeout(t);
  }, [anim]);

  // مشرط الشرير يقع بعد ما الضربة القاضية توصله، ويفضل واقع.
  useEffect(() => {
    if (!state.won) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t = window.setTimeout(() => setFallen(true), reduced ? 0 : 720);
    return () => window.clearTimeout(t);
  }, [state.won]);

  /**
   * حركات الضربة بـ Web Animations على نفس العناصر المركّبة.
   * السبب الجذري للاختفاء القديم: الشخصيتين كانوا مربوطين بـ
   * key={anim.key}، فكل ضربة (وكل انتهاء ضربة) كانت بتعيد تركيب
   * رفيق ومشرط الشرير من الصفر — الصورة والإكسسوارات والـ SVG
   * يترسموا تاني فيبانوا بيختفوا ويقفزوا. هنا مفيش إعادة تركيب:
   * نفس العنصر بيتحرك ويرجع مكانه، ولو جت ضربة جديدة بسرعة
   * القديمة بتتلغي وتبدأ من وضع السكون من غير قفزة.
   */
  useEffect(() => {
    if (!anim) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const hero = heroRef.current;
    const foe = villainRef.current;
    const stick = stickRef.current;
    [hero, foe, stick].forEach((el) => el?.getAnimations().forEach((a) => a.cancel()));
    const shake: Keyframe[] = [
      { transform: "translateX(0) rotate(0deg)" },
      { transform: "translateX(7px) rotate(4deg)", offset: 0.25 },
      { transform: "translateX(-6px) rotate(-4deg)", offset: 0.55 },
      { transform: "translateX(4px) rotate(2deg)", offset: 0.8 },
      { transform: "translateX(0) rotate(0deg)" },
    ];
    if (anim.kind === "rafiq-hit") {
      // رفيق يقرب ناحية مشرط الشرير (شمال) ويميل عليه…
      hero?.animate(
        [
          { transform: "translateX(0) translateY(0) rotate(0deg)" },
          { transform: "translateX(-38px) translateY(-7px) rotate(-4deg)", offset: 0.32 },
          { transform: "translateX(-58px) translateY(0) rotate(-6deg)", offset: 0.48 },
          { transform: "translateX(-58px) translateY(0) rotate(-6deg)", offset: 0.62 },
          { transform: "translateX(0) translateY(0) rotate(0deg)" },
        ],
        { duration: 760, easing: "cubic-bezier(0.16, 1, 0.3, 1)" }
      );
      // …والعصاية تترفع وتهوي على راسه حوالين القبضة.
      stick?.animate(
        [
          { transform: "rotate(0deg)" },
          { transform: "rotate(20deg)", offset: 0.3 },
          { transform: "rotate(-70deg)", offset: 0.48 },
          { transform: "rotate(-56deg)", offset: 0.62 },
          { transform: "rotate(0deg)" },
        ],
        { duration: 760, easing: "cubic-bezier(0.16, 1, 0.3, 1)" }
      );
      // الاهتزاز يبدأ لحظة وصول الضربة، مش قبلها.
      foe?.animate(shake, { duration: 430, delay: 330, easing: "ease-in-out" });
    } else {
      // مشرط الشرير يقرب ناحية رفيق (يمين) ويضربه بمخالبه…
      foe?.animate(
        [
          { transform: "translateX(0) translateY(0) rotate(0deg)" },
          { transform: "translateX(38px) translateY(-7px) rotate(5deg)", offset: 0.32 },
          { transform: "translateX(58px) translateY(0) rotate(7deg)", offset: 0.48 },
          { transform: "translateX(58px) translateY(0) rotate(7deg)", offset: 0.62 },
          { transform: "translateX(0) translateY(0) rotate(0deg)" },
        ],
        { duration: 760, easing: "cubic-bezier(0.16, 1, 0.3, 1)" }
      );
      // …ورفيق يهتز لحظة وصول الضربة، من غير ما حد يختفي.
      hero?.animate(shake, { duration: 430, delay: 330, easing: "ease-in-out" });
    }
  }, [anim]);

  if (!settings.battleEnabled || initialTotal.current < 2) return <>{children}</>;

  return (
    <BattleContext.Provider value={{ reportAnswer }}>
      <section
        aria-label={`معركة ${heroName} و${villain.name}`}
        data-testid="battle-arena"
        className="rafiq-battle-strip tactile-card no-print relative z-10 rounded-2xl px-2.5 py-2 sm:px-4"
      >
        {/* شريط معركة صغير ثابت فوق السؤال: رفيق/رفيقة على طرف،
            مشرط الشرير على الطرف التاني، وشريطا الدم بينهم —
            الضربة والاهتزاز ونجوم الدوخة كلها جوّه الشريط. */}
        <div className="flex items-center gap-2 sm:gap-3">
          <div ref={heroRef} className="relative z-20 w-11 shrink-0 sm:w-14 lg:w-16" aria-hidden="true">
            {anim?.kind === "villain-hit" && <DizzyStars />}
            <div style={{ transform: "scaleX(-1)" }}>
              <RafiqAvatar mood="happy" className="w-full" showChild />
            </div>
            <StickAndFist ref={stickRef} />
          </div>

          <div className="min-w-0 flex-1">
            <div className="mb-1 flex items-center gap-1.5">
              <Swords className="h-3.5 w-3.5 shrink-0 text-[#C44A20]" aria-hidden="true" />
              <h2 className="whitespace-nowrap text-[12px] font-extrabold text-[#1F242B] sm:text-sm">
                معركة {heroName} و{villain.name}
              </h2>
              <span
                className="hidden whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-extrabold text-white sm:inline-block"
                style={{ background: villain.color }}
              >
                {villain.title}
              </span>
              <NewBadge featureId="battle" />
            </div>
            <div className="flex items-start gap-2.5 sm:gap-4">
              <HpBar label={heroName} hp={state.rafiqHp} max={RAFIQ_MAX_HP} color="#146B5E" />
              <HpBar label={villain.name} hp={state.villainHp} max={state.villainMaxHp} color="#C93B3B" />
            </div>
          </div>

          <div
            ref={villainRef}
            aria-hidden="true"
            className={`relative z-10 shrink-0 ${villain.tier >= 3 ? "w-12 sm:w-16 lg:w-[72px]" : "w-11 sm:w-14 lg:w-16"}`}
            style={{
              transform: fallen ? "rotate(-72deg) translateY(8px)" : undefined,
              transformOrigin: "50% 92%",
              opacity: fallen ? 0.55 : undefined,
              transition: fallen ? "transform 0.45s ease-in, opacity 0.45s ease-in" : undefined,
            }}
          >
            {anim?.kind === "rafiq-hit" && !state.won && <DizzyStars />}
            <VillainArt villain={villain} dizzy={anim?.kind === "rafiq-hit"} dead={state.won} />
          </div>
        </div>

        {state.won ? (
          <div className="absolute inset-x-0 -bottom-3 z-40 flex justify-center">
            <span className="inline-flex flex-wrap items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-[#146B5E] px-3 py-1 text-[12px] font-extrabold text-white shadow-md sm:text-[13px]">
              <Sparkles className="h-3.5 w-3.5" /> كسبت المعركة يا بطل! وقع {villain.name}
              {reward && reward.xp > 0 ? (
                <span className="inline-flex items-center gap-0.5">
                  +{reward.xp} <Star className="h-3.5 w-3.5 text-[#F2B705]" fill="#F2B705" /> XP
                </span>
              ) : reward?.already ? (
                <span className="text-[11px]">(مكافأة المجموعة دي اتاخدت قبل كده)</span>
              ) : null}
            </span>
          </div>
        ) : state.revives > 0 && anim?.kind === "villain-hit" ? (
          <div className="absolute inset-x-0 -bottom-3 z-40 flex justify-center">
            <span className="whitespace-nowrap rounded-full bg-[#2457A7] px-3 py-1 text-[12px] font-extrabold text-white shadow-md">
              {heroName} قام تاني! كمّل يا بطل
            </span>
          </div>
        ) : null}
      </section>
      {children}
    </BattleContext.Provider>
  );
}
