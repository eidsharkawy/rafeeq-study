"use client";

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Heart, PawPrint, Sparkles, Star } from "lucide-react";
import { useApp } from "../AppProvider";
import { useEquippedLook } from "./RafiqAvatar";
import { NewBadge } from "../NewBadge";
import { playChaseSound } from "@/lib/tts";
import {
  RAFIQ_HIT_DAMAGE,
  RAFIQ_MAX_HP,
  applyBattleAnswer,
  initialBattle,
  villainForTotal,
  type BattleState,
  type VillainTier,
} from "@/lib/battle-core";
import { BATTLE_THEMES } from "@/lib/game-characters";
import { useBattleTheme } from "./useBattleTheme";
import {
  AlienArt,
  AstroArt,
  DinoArt,
  DragonArt,
  ExplorerArt,
  KnightArt,
  RobotArt,
  SuperHeroArt,
  ThemedBattleHeroArt,
} from "./BattleCharacters";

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

/** ChoiceQuestion يبلّغ المطاردة عند ظهور نتيجة إجابة (لو فيه مطاردة شغالة). */
export function useBattleReporter() {
  return useContext(BattleContext);
}

/**
 * مكوّن صغير لصفحات الأسئلة اللي مش بتستخدم ChoiceQuestion:
 * يبلّغ المطاردة مرة واحدة لكل سؤال عند تأكيد الإجابة.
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

/**
 * الفأر البطل — شخصية أصلية مرسومة SVG بنفس هوية البرنامج
 * (مش أي شخصية كرتونية معروفة): ودن كبيرة وردي، سن أمامي،
 * ديل طويل، وكاب رفيق البرتقالي (أو فيونكة لرفيقة، أو التاج
 * المجهز من المتجر). ماسك مطرقة كرتونية في إيده الأمامية،
 * ورجليه مجموعات مستقلة بتلف وقت الجري.
 */
function MouseArt({
  girl,
  crown,
  dizzy,
  scared,
}: {
  girl: boolean;
  crown: boolean;
  dizzy: boolean;
  scared: boolean;
}) {
  const fur = "#A9BCC9";
  const furDark = "#7E97A8";
  const cream = "#FFF3D6";
  const pink = "#F2A7B8";
  return (
    <svg viewBox="0 0 220 180" className="chase-idle block h-full w-full overflow-visible" aria-hidden="true" focusable={false}>
      {/* الديل الطويل بيتموّج وراه */}
      <path d="M168 128 Q214 122 210 84 Q208 62 192 58" stroke="#D98A9E" strokeWidth="7" fill="none" strokeLinecap="round" />
      <path d="M168 128 Q214 122 210 84" stroke="#EFB3C2" strokeWidth="2.6" fill="none" strokeLinecap="round" />
      {/* الرجل الخلفية */}
      <g data-leg="back" style={{ transformBox: "fill-box", transformOrigin: "50% 8%" }}>
        <path d="M142 132 L146 158" stroke={furDark} strokeWidth="13" strokeLinecap="round" />
        <ellipse cx="138" cy="164" rx="17" ry="7.5" fill={furDark} />
        <path d="M126 161 l-6 3 M127 166 l-6 2" stroke={pink} strokeWidth="3" strokeLinecap="round" />
      </g>
      {/* الدراع الخلفية بتجري معاه */}
      <path d="M138 104 Q162 112 168 130" stroke={furDark} strokeWidth="11" fill="none" strokeLinecap="round" />
      <circle cx="169" cy="132" r="7" fill={pink} />
      {/* الجسم */}
      <ellipse cx="126" cy="106" rx="54" ry="43" fill={fur} />
      <ellipse cx="112" cy="122" rx="34" ry="27" fill={cream} />
      {/* صديري رفيق الأخضر */}
      <path d="M88 76 Q126 62 162 80 Q168 104 158 128 Q126 112 92 126 Q80 100 88 76 Z" fill="#146B5E" opacity="0.92" />
      <path d="M112 70 L126 118 L140 70 Q126 64 112 70 Z" fill={cream} />
      <circle cx="126" cy="92" r="4.5" fill="#F2B705" />
      {/* الرجل الأمامية */}
      <g data-leg="front" style={{ transformBox: "fill-box", transformOrigin: "50% 8%" }}>
        <path d="M100 134 L96 158" stroke={fur} strokeWidth="13" strokeLinecap="round" />
        <ellipse cx="88" cy="164" rx="17" ry="7.5" fill={fur} />
        <path d="M76 161 l-6 3 M77 166 l-6 2" stroke={pink} strokeWidth="3" strokeLinecap="round" />
      </g>
      {/* الودن البعيدة */}
      <circle cx="112" cy="34" r="19" fill={furDark} />
      <circle cx="112" cy="34" r="11" fill="#E58CA2" />
      {/* الراس */}
      <circle cx="74" cy="72" r="39" fill={fur} />
      {/* الودن الكبيرة */}
      <circle cx="100" cy="36" r="25" fill={fur} />
      <circle cx="100" cy="36" r="15.5" fill={pink} />
      <circle cx="100" cy="36" r="8" fill="#F7C3D0" />
      {/* الخطم والمناخير والشنب */}
      <ellipse cx="44" cy="88" rx="27" ry="18" fill={cream} />
      <circle cx="20" cy="80" r="7" fill="#E56B8C" />
      <circle cx="17.5" cy="77.5" r="2.2" fill="#FFD3DE" />
      <path d="M30 88 L2 82 M31 94 L4 96 M34 99 L12 108" stroke="#5C6370" strokeWidth="2.4" strokeLinecap="round" />
      {/* العين */}
      {dizzy ? (
        <g stroke="#1F242B" strokeWidth="5.5" strokeLinecap="round">
          <path d="M56 56 l17 17 M73 56 L56 73" />
        </g>
      ) : (
        <g>
          <ellipse cx="64" cy="64" rx="11" ry="13" fill="#FFFDF9" />
          <circle cx={scared ? 64 : 59} cy="66" r={scared ? 4 : 5.5} fill="#1F242B" />
          <circle cx="57" cy="61" r="2" fill="#FFFDF9" />
          <path d={scared ? "M50 46 Q64 40 78 47" : "M50 50 Q64 43 78 49"} stroke="#1F242B" strokeWidth="4.5" fill="none" strokeLinecap="round" />
          {girl && <path d="M52 54 l-7 -5 M56 50 l-5 -7" stroke="#1F242B" strokeWidth="3.4" strokeLinecap="round" />}
        </g>
      )}
      {/* البُق والسن الأمامي */}
      {dizzy ? (
        <g>
          <ellipse cx="46" cy="102" rx="10" ry="8" fill="#5E1F1F" />
          <ellipse cx="46" cy="108" rx="6.5" ry="5" fill="#E56B8C" />
        </g>
      ) : scared ? (
        <ellipse cx="46" cy="100" rx="7" ry="9" fill="#5E1F1F" />
      ) : (
        <g>
          <path d="M34 98 Q52 112 72 100" stroke="#1F242B" strokeWidth="4.5" fill="none" strokeLinecap="round" />
          <rect x="44" y="103" width="11" height="13" rx="3" fill="#FFFDF9" stroke="#D8CDB8" strokeWidth="1.6" />
          <path d="M49.5 104 v11" stroke="#D8CDB8" strokeWidth="1.6" />
        </g>
      )}
      <circle cx="84" cy="90" r="7" fill={pink} opacity="0.55" />
      {/* الكاب / الفيونكة / التاج المجهز — بيتحرك مع الشخصية */}
      {crown ? (
        <g transform="rotate(-10 76 34)">
          <path d="M44 44 L38 12 L62 30 L78 6 L94 30 L116 12 L110 44 Q77 54 44 44 Z" fill="#F2B705" stroke="#D99A06" strokeWidth="3.5" strokeLinejoin="round" />
          <circle cx="77" cy="34" r="6" fill="#C93B3B" />
        </g>
      ) : girl ? (
        <g transform="rotate(-14 104 22)">
          <path d="M104 22 L76 6 Q64 22 76 38 Z M104 22 L132 6 Q144 22 132 38 Z" fill="#E56B8C" stroke="#C94F73" strokeWidth="3" strokeLinejoin="round" />
          <circle cx="104" cy="22" r="8" fill="#C94F73" />
        </g>
      ) : (
        <g transform="rotate(-8 74 40) translate(4 -7)">
          <path d="M38 52 Q42 14 78 12 Q112 14 114 50 Q76 38 38 52 Z" fill="#C44A20" />
          <path d="M78 12 Q66 30 64 44 M78 12 Q90 30 92 44" stroke="#C44A20" strokeWidth="4" fill="none" strokeLinecap="round" />
          <circle cx="78" cy="12" r="6.5" fill="#F2B705" />
          <path d="M6 56 Q40 44 66 50 Q68 62 48 64 Q18 66 6 56 Z" fill="#2457A7" />
        </g>
      )}
      {/* الدراع الأمامية + المطرقة في الإيد */}
      <g data-hammer style={{ transformBox: "fill-box", transformOrigin: "88% 92%" }}>
        <path d="M64 90 L26 34" stroke="#8A5A2B" strokeWidth="8" strokeLinecap="round" />
        <path d="M64 90 L26 34" stroke="#B07A3F" strokeWidth="3" strokeLinecap="round" />
        <g transform="rotate(-38 24 30)">
          <rect x="-8" y="12" width="64" height="36" rx="13" fill="#C93B3B" />
          <rect x="-8" y="12" width="64" height="13" rx="6.5" fill="#C44A20" />
          <rect x="18" y="12" width="12" height="36" fill="#F2B705" />
        </g>
      </g>
      <path d="M94 104 Q76 100 66 90" stroke={fur} strokeWidth="12" fill="none" strokeLinecap="round" />
      <circle cx="64" cy="90" r="9" fill={pink} />
      <path d="M58 84 Q64 90 58 96 M64 83 Q70 90 64 97" stroke="#D98A9E" strokeWidth="2.4" fill="none" strokeLinecap="round" />
    </svg>
  );
}

/**
 * مشرط الشرير القط — شخصية أصلية مرسومة SVG: ودان مثلثة،
 * مخطط، شنب طويل، مخالب وأنياب، ولونه ولقبه بيقووا مع المستوى.
 * وقت الضربة عينيه تبقى X ولسانه يطلع وورم كرتوني يطلع في راسه.
 */
function CatArt({
  villain,
  dizzy,
  dead,
  laughing,
}: {
  villain: VillainTier;
  dizzy: boolean;
  dead: boolean;
  laughing: boolean;
}) {
  const t = villain.tier;
  const cream = "#FFF3D6";
  const pink = "#F2A7B8";
  const hurt = dizzy || dead;
  return (
    <svg viewBox="0 0 220 180" className="chase-idle block h-full w-full overflow-visible" aria-hidden="true" focusable={false}>
      {/* الديل المخطط المرفوع */}
      <path d="M56 126 Q8 116 14 66 Q17 40 36 34" stroke={villain.color} strokeWidth="15" fill="none" strokeLinecap="round" />
      <path d="M22 92 l14 5 M16 68 l15 3 M24 46 l13 7" stroke={villain.dark} strokeWidth="6" strokeLinecap="round" />
      {/* الرجل الخلفية */}
      <g data-leg="back" style={{ transformBox: "fill-box", transformOrigin: "50% 8%" }}>
        <path d="M82 134 L78 158" stroke={villain.dark} strokeWidth="15" strokeLinecap="round" />
        <ellipse cx="88" cy="164" rx="18" ry="8" fill={villain.dark} />
        <path d="M100 160 l7 2 M101 166 l7 1" stroke={cream} strokeWidth="3.4" strokeLinecap="round" />
      </g>
      {/* الدراع البعيدة */}
      <path d="M84 106 Q60 116 56 136" stroke={villain.dark} strokeWidth="12" fill="none" strokeLinecap="round" />
      <circle cx="56" cy="138" r="8" fill={villain.dark} />
      {/* الجسم المخطط */}
      <ellipse cx="104" cy="108" rx="56" ry="44" fill={villain.color} />
      <path d="M70 74 Q78 92 72 112 M96 66 Q102 84 98 100 M132 72 Q126 90 132 108" stroke={villain.dark} strokeWidth="7" fill="none" strokeLinecap="round" opacity="0.55" />
      <ellipse cx="118" cy="124" rx="34" ry="27" fill={cream} opacity="0.92" />
      {/* الرجل الأمامية */}
      <g data-leg="front" style={{ transformBox: "fill-box", transformOrigin: "50% 8%" }}>
        <path d="M128 136 L134 158" stroke={villain.color} strokeWidth="15" strokeLinecap="round" />
        <ellipse cx="144" cy="164" rx="18" ry="8" fill={villain.color} />
        <path d="M156 160 l7 2 M157 166 l7 1" stroke={cream} strokeWidth="3.4" strokeLinecap="round" />
      </g>
      {/* الودان المثلثة */}
      <path d={`M112 48 L${104 - t * 2} ${8 - t} L142 30 Z`} fill={villain.color} stroke={villain.dark} strokeWidth="3" strokeLinejoin="round" />
      <path d={`M168 46 L${182 + t * 2} ${6 - t} L186 40 Z`} fill={villain.color} stroke={villain.dark} strokeWidth="3" strokeLinejoin="round" />
      <path d="M114 40 L110 20 L130 32 Z M170 38 L178 18 L182 36 Z" fill={pink} />
      {/* الراس */}
      <circle cx="146" cy="72" r="41" fill={villain.color} />
      <path d="M128 36 Q132 48 128 58 M148 32 Q152 44 148 54 M168 36 Q164 48 168 58" stroke={villain.dark} strokeWidth="5.5" fill="none" strokeLinecap="round" opacity="0.6" />
      {t >= 4 && (
        <g transform="rotate(8 146 30)">
          <path d="M116 38 L110 8 L134 26 L148 2 L162 26 L186 8 L180 38 Q148 48 116 38 Z" fill="#F2B705" stroke="#D99A06" strokeWidth="3.5" strokeLinejoin="round" />
          <circle cx="148" cy="30" r="6" fill="#C93B3B" />
        </g>
      )}
      {/* الورم الكرتوني بعد خبطة المطرقة */}
      <g data-bump style={{ transformBox: "fill-box", transformOrigin: "50% 100%", transform: "scale(0)" }}>
        <ellipse cx="140" cy="24" rx="15" ry="17" fill="#E58CA2" />
        <ellipse cx="140" cy="14" rx="9" ry="9" fill="#F2A7B8" />
        <path d="M132 20 q8 -7 16 0" stroke="#C94F73" strokeWidth="3" fill="none" strokeLinecap="round" />
      </g>
      {/* الخطم والمناخير والشنب */}
      <ellipse cx="176" cy="90" rx="26" ry="18" fill={cream} />
      <path d="M196 80 L208 80 L202 90 Z" fill="#E56B8C" strokeLinejoin="round" />
      <path d="M192 92 L218 86 M193 98 L218 100 M190 103 L212 112" stroke="#1F242B" strokeWidth="2.6" strokeLinecap="round" />
      {/* العيون */}
      {hurt ? (
        <g stroke="#1F242B" strokeWidth="5.5" strokeLinecap="round">
          <path d="M126 58 l16 16 M142 58 L126 74" />
          <path d="M160 58 l16 16 M176 58 L160 74" />
        </g>
      ) : (
        <g>
          <path d="M118 50 L146 62 M184 50 L156 62" stroke="#1F242B" strokeWidth="6.5" strokeLinecap="round" />
          <ellipse cx="134" cy="70" rx="10" ry="12" fill="#FFFDF9" />
          <ellipse cx="168" cy="70" rx="10" ry="12" fill="#FFFDF9" />
          <ellipse cx="138" cy="72" rx="3.4" ry="7" fill="#1F242B" />
          <ellipse cx="172" cy="72" rx="3.4" ry="7" fill="#1F242B" />
        </g>
      )}
      {/* البُق والأنياب واللسان */}
      {hurt ? (
        <g>
          <ellipse cx="178" cy="104" rx="12" ry="9" fill="#5E1F1F" />
          <ellipse cx="184" cy="114" rx="8" ry="11" fill="#E56B8C" transform="rotate(-18 184 114)" />
          <path d="M168 98 l4 10 l5 -9" fill="#FFFDF9" />
        </g>
      ) : laughing ? (
        <g>
          <path d="M158 98 Q180 122 200 98 Q196 120 179 121 Q162 120 158 98 Z" fill="#5E1F1F" />
          <path d="M164 102 l5 12 l6 -10 M186 104 l6 10 l5 -12" fill="#FFFDF9" />
        </g>
      ) : (
        <g>
          <path d="M160 102 Q180 92 198 102" stroke="#1F242B" strokeWidth="4.5" fill="none" strokeLinecap="round" />
          <path d="M168 100 l4 12 l6 -11 M188 100 l5 11 l4 -12" fill="#FFFDF9" stroke="#D8CDB8" strokeWidth="1.2" />
        </g>
      )}
      {/* الدراع الأمامية بالمخالب — بتخبط وقت الغلط */}
      <g data-paw style={{ transformBox: "fill-box", transformOrigin: "12% 18%" }}>
        <path d="M142 104 Q168 112 180 132" stroke={villain.color} strokeWidth="14" fill="none" strokeLinecap="round" />
        <circle cx="182" cy="134" r="11" fill={villain.color} />
        <path d="M188 126 l11 -4 M192 134 l12 1 M188 142 l10 6" stroke={cream} strokeWidth="4" strokeLinecap="round" />
      </g>
    </svg>
  );
}

function HpBar({
  label,
  displayLabel,
  hp,
  max,
  color,
  hurt,
}: {
  label: string;
  displayLabel?: string;
  hp: number;
  max: number;
  color: string;
  hurt?: boolean;
}) {
  const shownLabel = displayLabel || label;
  const pct = Math.max(0, Math.min(100, Math.round((hp / max) * 100)));
  return (
    <div className="min-w-0 flex-1">
      <div className="mb-0.5 flex items-center justify-between gap-1 text-[11px] font-extrabold text-[#1F242B] sm:text-[12px]">
        {/* الاسم كامل دايماً، من غير قص */}
        <span className="whitespace-nowrap truncate">{shownLabel}</span>
        <span className="inline-flex shrink-0 items-center gap-0.5 text-[11px] text-[#5C6370] sm:gap-1 sm:text-[12px]">
          <Heart
            className={`h-3 w-3 text-[#C93B3B] transition-transform ${hurt ? "scale-125" : ""}`}
            fill="#C93B3B"
            aria-hidden="true"
          />
          {hp}/{max}
        </span>
      </div>
      <div
        className="h-[11px] overflow-hidden rounded-full border border-[#E4D9C8] bg-[#FFFDF9]/90 shadow-inner"
        role="progressbar"
        aria-label={`دم ${shownLabel}`}
        aria-valuenow={hp}
        aria-valuemin={0}
        aria-valuemax={max}
      >
        <div
          className="h-full rounded-full transition-all duration-500"
          style={{
            width: `${pct}%`,
            background: `linear-gradient(90deg, ${color}, ${color}CC)`,
            boxShadow: pct > 0 ? `0 0 8px ${color}44` : undefined,
          }}
        />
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

/** غبار الجري + خطوط السرعة ورا اللي بيجري (بتتحرك WAAPI وقت المطاردة). */
function RunEffects({ side }: { side: "hero" | "foe" }) {
  const dustPos =
    side === "hero"
      ? ["right-0 bottom-0", "right-3 bottom-1", "right-6 bottom-0", "right-1 bottom-2", "right-8 bottom-1", "right-4 bottom-0"]
      : ["left-0 bottom-0", "left-3 bottom-1", "left-6 bottom-0", "left-1 bottom-2", "left-8 bottom-1", "left-4 bottom-0"];
  return (
    <>
      {dustPos.map((pos, i) => (
        <span
          key={i}
          data-dust
          aria-hidden="true"
          className={`pointer-events-none absolute z-0 rounded-full bg-[#D8CDB8] opacity-0 ${pos} ${i % 2 ? "h-3 w-3" : "h-4 w-4"}`}
        />
      ))}
      {[0, 1, 2].map((i) => (
        <span
          key={`line-${i}`}
          data-speedline
          aria-hidden="true"
          className={`pointer-events-none absolute z-0 h-[3px] w-7 rounded-full bg-[#B9A888] opacity-0 ${
            side === "hero" ? "right-0" : "left-0"
          }`}
          style={{ top: `${34 + i * 18}%` }}
        />
      ))}
      {/* انفجار الخبطة الكرتوني */}
      <svg
        data-impact
        viewBox="0 0 100 100"
        aria-hidden="true"
        focusable={false}
        className={`pointer-events-none absolute -top-4 z-40 h-12 w-12 opacity-0 ${side === "foe" ? "right-0" : "left-0"}`}
      >
        <path
          d="M50 2 L58 30 L86 14 L70 40 L98 42 L74 56 L94 76 L64 68 L62 98 L48 72 L28 92 L32 62 L4 66 L26 48 L6 30 L36 36 L30 8 L46 30 Z"
          fill="#F2B705"
          stroke="#C44A20"
          strokeWidth="4"
          strokeLinejoin="round"
        />
        <circle cx="50" cy="50" r="10" fill="#FFF3D6" />
      </svg>
    </>
  );
}

const CHASE_MS = 1680;

/**
 * «مطاردة الفأر ومشرط الشرير»: شريط صغير ثابت فوق السؤال
 * (مش ساحة كبيرة) عشان السؤال والاختيارات وزرار التالي يبانوا
 * من غير سكرول. صح = الفأر يجري برجلين بتلف وغبار، يخبط مشرط
 * القط بالمطرقة على راسه (نجوم دوخة + ورم)، ويرجع جري بفرامل
 * وانزلاق. غلط = مشرط يجري ورا الفأر ويخبطه بمخالبه، الفأر
 * يهتز ويتمطط، ومشرط يرجع جري. انطلاق وتمطط وانكماش بتوقيت
 * كرتوني، ومحدش بيختفي أو يقفز: الحركات WAAPI على نفس العناصر
 * من غير إعادة تركيب، ومسافة الجري بتتقاس من الشاشة فعلياً.
 * قواعد الدم والمكافأة زي ما هي: مشرط يقع قبل نهاية الأسئلة =
 * مكافأة XP مرة واحدة لكل مجموعة، ودم الفأر يخلص = يقوم ويكمل.
 * ولي الأمر يقدر يقفلها من الإعدادات، والصوت يحترم كتم الصوت.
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
  const { settings, soundMuted, character, activeChild, studentTheme } = useApp();
  // An active chase session is a question screen: it runs full-screen
  // with no shell chrome (the route-based list in AppShell only knows
  // /play, /exam, /exam-simulator — chase sessions also live inside
  // /daily-review, /bedtime-review, /challenges… where the sidebar
  // crowded the question, Abu Hazem video 2026-12-18). The provider
  // only mounts during a session, so it owns the body flag.
  useEffect(() => {
    document.body.classList.add("rafiq-session-live");
    return () => document.body.classList.remove("rafiq-session-live");
  }, []);
  const look = useEquippedLook();
  const { themeId, theme, setTheme } = useBattleTheme(activeChild?.id);
  const [initialTotal, setInitialTotal] = useState(total);
  const villain = villainForTotal(initialTotal);
  const [state, setState] = useState<BattleState>(() => initialBattle(initialTotal));
  const [anim, setAnim] = useState<{ key: number; kind: "rafiq-hit" | "villain-hit" } | null>(null);
  const [reward, setReward] = useState<{ xp: number; already: boolean } | null>(null);
  const [fallen, setFallen] = useState(false);
  const answeredRef = useRef<Set<string>>(new Set());
  const claimedRef = useRef(false);
  const wonRef = useRef(false);
  const heroRef = useRef<HTMLDivElement>(null);
  const foeRef = useRef<HTMLDivElement>(null);
  const heroName = character === "girl" ? "رفيقة" : "رفيق";
  const selectedHeroLabel = character === "girl" ? theme.heroNameFemale : theme.heroNameMale;

  useEffect(() => {
    if (answeredRef.current.size === 0 && initialTotal < 2 && total >= 2) {
      setInitialTotal(total);
      setState(initialBattle(total));
    }
  }, [total, initialTotal]);

  const reportAnswer = useCallback(
    (correct: boolean, questionKey: string) => {
      if (answeredRef.current.has(questionKey)) return;
      answeredRef.current.add(questionKey);
      // بعد الفوز مفيش مطاردة تاني: الحالة ثابتة والمشهد ثابت.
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
      // صوت مطاردة كوميدي خفيف، ويحترم كتم الصوت الحالي.
      playChaseSound(correct ? "mouse-attack" : "cat-attack", !soundMuted);
    },
    [setKey, villain, soundMuted]
  );

  useEffect(() => {
    if (lastResult) reportAnswer(lastResult.correct, lastResult.key);
  }, [lastResult, reportAnswer]);

  useEffect(() => {
    if (!anim) return;
    const t = window.setTimeout(() => setAnim(null), CHASE_MS + 60);
    return () => window.clearTimeout(t);
  }, [anim]);

  // مشرط الشرير يقع بعد ما خبطة المطرقة القاضية توصله، ويفضل واقع.
  useEffect(() => {
    if (!state.won) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t = window.setTimeout(() => setFallen(true), reduced ? 0 : 780);
    return () => window.clearTimeout(t);
  }, [state.won]);

  /**
   * كوريوجرافيا المطاردة بـ Web Animations على نفس العناصر المركّبة.
   * مسافة الجري بتتقاس من مواضع الشخصيتين على الشاشة، فالفأر/القط
   * يوصل لخصمه بالظبط على أي مقاس (موبايل/آيباد/لابتوب) ويرجع
   * لمكانه من غير قفزة. لو جت إجابة جديدة بسرعة، الحركات القديمة
   * بتتلغي وتبدأ من وضع السكون — الحركة ما بتعطلش السؤال اللي بعده.
   */
  useEffect(() => {
    if (!anim) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const hero = heroRef.current;
    const foe = foeRef.current;
    if (!hero || !foe) return;
    const all = [hero, foe, ...Array.from(hero.querySelectorAll("*")), ...Array.from(foe.querySelectorAll("*"))] as Element[];
    all.forEach((el) => el.getAnimations?.().forEach((a) => a.cancel()));

    const heroRect = hero.getBoundingClientRect();
    const foeRect = foe.getBoundingClientRect();
    const gap = Math.max(40, heroRect.left - foeRect.right);
    const mouseTravel = gap + foeRect.width * 0.52;
    const catTravel = gap + heroRect.width * 0.52;

    const q = (root: HTMLElement, sel: string) => root.querySelector<HTMLElement | SVGGraphicsElement>(sel);
    const qa = (root: HTMLElement, sel: string) =>
      Array.from(root.querySelectorAll<HTMLElement | SVGGraphicsElement>(sel));

    /** رجول بتلف بسرعة وقت الجري، كل رجل عكس التانية. */
    const runLegs = (root: HTMLElement, startMs: number, durMs: number) => {
      qa(root, "[data-leg]").forEach((leg, i) => {
        leg.animate(
          [{ transform: "rotate(42deg)" }, { transform: "rotate(-42deg)" }],
          {
            duration: 105,
            delay: startMs + i * 52,
            iterations: Math.max(2, Math.round(durMs / 105)),
            direction: "alternate",
            easing: "ease-in-out",
          }
        );
      });
    };
    /** غبار + خطوط سرعة ورا اللي بيجري. */
    const runEffects = (root: HTMLElement, startMs: number, durMs: number, dir: 1 | -1) => {
      qa(root, "[data-dust]").forEach((puff, i) => {
        puff.animate(
          [
            { opacity: 0, transform: "translate(0,0) scale(0.4)" },
            { opacity: 0.85, transform: `translate(${-dir * (14 + i * 5)}px,${-4 - i * 2}px) scale(1.15)`, offset: 0.45 },
            { opacity: 0, transform: `translate(${-dir * (30 + i * 8)}px,${-12 - i * 3}px) scale(1.7)` },
          ],
          { duration: 420, delay: startMs + i * 68, iterations: Math.max(1, Math.round(durMs / 420)), easing: "ease-out" }
        );
      });
      qa(root, "[data-speedline]").forEach((line, i) => {
        line.animate(
          [
            { opacity: 0, transform: "translateX(0) scaleX(0.5)" },
            { opacity: 0.8, offset: 0.35 },
            { opacity: 0, transform: `translateX(${-dir * 34}px) scaleX(1.5)` },
          ],
          { duration: 300, delay: startMs + i * 90, iterations: Math.max(1, Math.round(durMs / 300)), easing: "ease-out" }
        );
      });
    };
    /** لفّة الرجوع: الشخصية تلف وشها لاتجاه الجري وترجع تلف في الآخر. */
    const flipTurn = (root: HTMLElement) => {
      q(root, "[data-flip]")?.animate(
        [
          { transform: "scaleX(1)", offset: 0 },
          { transform: "scaleX(1)", offset: 0.575 },
          { transform: "scaleX(0.08) scaleY(1.06)", offset: 0.6 },
          { transform: "scaleX(-1)", offset: 0.625 },
          { transform: "scaleX(-1)", offset: 0.925 },
          { transform: "scaleX(0.08) scaleY(1.06)", offset: 0.955 },
          { transform: "scaleX(1)", offset: 0.985 },
          { transform: "scaleX(1)", offset: 1 },
        ],
        { duration: CHASE_MS, easing: "ease-in-out" }
      );
    };
    /** جري كرتوني: انكماش استعداد، انطلاق متمطط، نطّات جري، فرامل وانزلاق. */
    const chaseRun = (dir: 1 | -1, travel: number): Keyframe[] => {
      const x = (f: number) => dir * travel * f;
      const frames: Keyframe[] = [
        { transform: "translate(0,0) rotate(0deg) scale(1,1)", offset: 0 },
        // انكماش الاستعداد قبل الانطلاق
        { transform: `translate(${x(-0.02)}px,3px) rotate(${-dir * 5}deg) scale(1.14,0.8)`, offset: 0.07 },
        // انطلاق متمطط
        { transform: `translate(${x(0.16)}px,-7px) rotate(${dir * 7}deg) scale(1.18,0.88)`, offset: 0.13 },
      ];
      // نطّات الجري لحد الخصم
      const hops = 5;
      for (let i = 1; i <= hops; i++) {
        const f = 0.16 + (0.84 - 0.16) * (i / hops);
        frames.push({
          transform: `translate(${x(f)}px,${i % 2 ? -8 : 0}px) rotate(${dir * (i % 2 ? 8 : 4)}deg) scale(${i % 2 ? "1.12,0.92" : "0.96,1.05"})`,
          offset: 0.13 + (0.4 - 0.13) * (i / hops),
        });
      }
      frames.push(
        // فرامل وانزلاق قبل الخبطة
        { transform: `translate(${x(1.015)}px,2px) rotate(${-dir * 9}deg) scale(0.9,1.1)`, offset: 0.435 },
        { transform: `translate(${x(1)}px,0) rotate(${dir * 3}deg) scale(1.05,0.95)`, offset: 0.47 },
        // لحظة الخبطة: اندفاع لقدام
        { transform: `translate(${x(1.03)}px,-3px) rotate(${dir * 10}deg) scale(1.1,0.92)`, offset: 0.515 },
        // نطة فرحة / ضحكة بعد الخبطة
        { transform: `translate(${x(0.97)}px,-13px) rotate(${-dir * 6}deg) scale(0.94,1.1)`, offset: 0.575 },
        { transform: `translate(${x(0.94)}px,2px) rotate(0deg) scale(1.14,0.82)`, offset: 0.625 }
      );
      // الجري راجع لمكانه
      for (let i = 1; i <= hops; i++) {
        const f = 0.94 - 0.94 * (i / hops);
        frames.push({
          transform: `translate(${x(Math.max(f, 0.02))}px,${i % 2 ? -8 : 0}px) rotate(${-dir * (i % 2 ? 8 : 4)}deg) scale(${i % 2 ? "1.12,0.92" : "0.96,1.05"})`,
          offset: 0.625 + (0.9 - 0.625) * (i / hops),
        });
      }
      frames.push(
        // انزلاق الفرامل عند الوصول
        { transform: `translate(${x(-0.035)}px,2px) rotate(${dir * 10}deg) scale(0.88,1.12)`, offset: 0.93 },
        { transform: "translate(0,1px) rotate(-2deg) scale(1.1,0.9)", offset: 0.965 },
        { transform: "translate(0,0) rotate(0deg) scale(1,1)", offset: 1 }
      );
      return frames;
    };
    const impactBurst = (root: HTMLElement) => {
      q(root, "[data-impact]")?.animate(
        [
          { opacity: 0, transform: "scale(0.3) rotate(-18deg)" },
          { opacity: 1, transform: "scale(1.25) rotate(8deg)", offset: 0.35 },
          { opacity: 1, transform: "scale(1.05) rotate(14deg)", offset: 0.65 },
          { opacity: 0, transform: "scale(1.45) rotate(24deg)" },
        ],
        { duration: 460, delay: CHASE_MS * 0.5, easing: "ease-out" }
      );
    };

    if (anim.kind === "rafiq-hit") {
      // الفأر يجري شمال ناحية مشرط، يخبطه بالمطرقة، ويرجع جري.
      hero.animate(chaseRun(-1, mouseTravel), { duration: CHASE_MS, easing: "linear" });
      flipTurn(hero);
      runLegs(hero, CHASE_MS * 0.1, CHASE_MS * 0.3);
      runLegs(hero, CHASE_MS * 0.63, CHASE_MS * 0.27);
      runEffects(hero, CHASE_MS * 0.1, CHASE_MS * 0.3, -1);
      runEffects(hero, CHASE_MS * 0.63, CHASE_MS * 0.27, 1);
      // المطرقة تترفع ورا راسه وهو بيجري وتهوي على راس مشرط.
      q(hero, "[data-hammer]")?.animate(
        [
          { transform: "rotate(0deg)", offset: 0 },
          { transform: "rotate(38deg)", offset: 0.16 },
          { transform: "rotate(52deg)", offset: 0.42 },
          { transform: "rotate(-58deg)", offset: 0.515 },
          { transform: "rotate(-40deg)", offset: 0.56 },
          { transform: "rotate(24deg)", offset: 0.64 },
          { transform: "rotate(0deg)", offset: 0.9 },
          { transform: "rotate(0deg)", offset: 1 },
        ],
        { duration: CHASE_MS, easing: "ease-in-out" }
      );
      // مشرط ينكمش من الخبطة، يهتز دايخ، والورم يطلع في راسه.
      foe.animate(
        [
          { transform: "translate(0,0) scale(1,1)", offset: 0 },
          { transform: "translate(0,0) scale(1,1)", offset: 0.5 },
          { transform: "translate(-7px,5px) rotate(-4deg) scale(1.18,0.76)", offset: 0.545 },
          { transform: "translate(5px,0) rotate(5deg) scale(0.92,1.12)", offset: 0.62 },
          { transform: "translate(-5px,0) rotate(-5deg) scale(1.06,0.94)", offset: 0.7 },
          { transform: "translate(4px,0) rotate(4deg) scale(0.97,1.05)", offset: 0.78 },
          { transform: "translate(-2px,0) rotate(-2deg) scale(1.02,0.98)", offset: 0.87 },
          { transform: "translate(0,0) rotate(0deg) scale(1,1)", offset: 1 },
        ],
        { duration: CHASE_MS, easing: "ease-in-out" }
      );
      q(foe, "[data-bump]")?.animate(
        [
          { transform: "scale(0)", offset: 0 },
          { transform: "scale(0)", offset: 0.5 },
          { transform: "scale(1.35)", offset: 0.58 },
          { transform: "scale(0.9)", offset: 0.68 },
          { transform: "scale(1.1)", offset: 0.8 },
          { transform: "scale(1)", offset: 0.92 },
          { transform: "scale(0)", offset: 1 },
        ],
        { duration: CHASE_MS, easing: "ease-out" }
      );
      impactBurst(foe);
    } else {
      // مشرط يجري يمين ورا الفأر، يخبطه بمخالبه، ويرجع جري ضاحك.
      foe.animate(chaseRun(1, catTravel), { duration: CHASE_MS, easing: "linear" });
      flipTurn(foe);
      runLegs(foe, CHASE_MS * 0.1, CHASE_MS * 0.3);
      runLegs(foe, CHASE_MS * 0.63, CHASE_MS * 0.27);
      runEffects(foe, CHASE_MS * 0.1, CHASE_MS * 0.3, 1);
      runEffects(foe, CHASE_MS * 0.63, CHASE_MS * 0.27, -1);
      // مخلب مشرط يترفع ويهوي على الفأر.
      q(foe, "[data-paw]")?.animate(
        [
          { transform: "rotate(0deg)", offset: 0 },
          { transform: "rotate(-44deg)", offset: 0.2 },
          { transform: "rotate(-58deg)", offset: 0.43 },
          { transform: "rotate(34deg)", offset: 0.515 },
          { transform: "rotate(18deg)", offset: 0.57 },
          { transform: "rotate(-20deg)", offset: 0.66 },
          { transform: "rotate(0deg)", offset: 0.9 },
          { transform: "rotate(0deg)", offset: 1 },
        ],
        { duration: CHASE_MS, easing: "ease-in-out" }
      );
      // الفأر يرتعش وهو شايفه جاي، يتفعص من الخبطة ويتمطط وهو بيهتز.
      hero.animate(
        [
          { transform: "translate(0,0) scale(1,1)", offset: 0 },
          { transform: "translate(2px,0) scale(0.97,1.04)", offset: 0.3 },
          { transform: "translate(-2px,0) scale(0.97,1.04)", offset: 0.38 },
          { transform: "translate(2px,1px) scale(0.95,1.06)", offset: 0.46 },
          { transform: "translate(8px,6px) rotate(5deg) scale(1.22,0.7)", offset: 0.545 },
          { transform: "translate(-4px,-6px) rotate(-6deg) scale(0.82,1.24)", offset: 0.63 },
          { transform: "translate(4px,0) rotate(5deg) scale(1.1,0.9)", offset: 0.71 },
          { transform: "translate(-3px,0) rotate(-4deg) scale(0.93,1.1)", offset: 0.79 },
          { transform: "translate(2px,0) rotate(2deg) scale(1.04,0.96)", offset: 0.88 },
          { transform: "translate(0,0) rotate(0deg) scale(1,1)", offset: 1 },
        ],
        { duration: CHASE_MS, easing: "ease-in-out" }
      );
      impactBurst(hero);
    }
  }, [anim]);

  if (!settings.battleEnabled || initialTotal < 2) return <>{children}</>;

  const mouseDizzy = anim?.kind === "villain-hit";
  const catDizzy = anim?.kind === "rafiq-hit";
  const crownEquipped = look.hat === "hat-crown";

  const renderHeroFighter = () => {
    if (themeId === "knight-dragon") {
      return <KnightArt girl={character === "girl"} crown={crownEquipped} dizzy={mouseDizzy} />;
    }
    if (themeId === "astronaut-alien") {
      return <AstroArt girl={character === "girl"} crown={crownEquipped} dizzy={mouseDizzy} />;
    }
    if (themeId === "hero-robot") {
      return <SuperHeroArt girl={character === "girl"} crown={crownEquipped} dizzy={mouseDizzy} />;
    }
    if (themeId === "explorer-dino") {
      return <ExplorerArt girl={character === "girl"} crown={crownEquipped} dizzy={mouseDizzy} />;
    }
    if (studentTheme === "cartoon" || studentTheme === "anime") {
      return (
        <ThemedBattleHeroArt
          studentTheme={studentTheme}
          girl={character === "girl"}
          crown={crownEquipped}
          dizzy={mouseDizzy}
          outfit={look.outfit}
        />
      );
    }
    return (
      <MouseArt
        girl={character === "girl"}
        crown={crownEquipped}
        dizzy={mouseDizzy}
        scared={mouseDizzy}
      />
    );
  };

  const renderFoeFighter = () => {
    if (themeId === "knight-dragon") {
      return <DragonArt dizzy={catDizzy} dead={state.won} laughing={mouseDizzy} />;
    }
    if (themeId === "astronaut-alien") {
      return <AlienArt dizzy={catDizzy} dead={state.won} laughing={mouseDizzy} />;
    }
    if (themeId === "hero-robot") {
      return <RobotArt dizzy={catDizzy} dead={state.won} laughing={mouseDizzy} />;
    }
    if (themeId === "explorer-dino") {
      return <DinoArt dizzy={catDizzy} dead={state.won} laughing={mouseDizzy} />;
    }
    return <CatArt villain={villain} dizzy={catDizzy} dead={state.won} laughing={mouseDizzy} />;
  };

  return (
    <BattleContext.Provider value={{ reportAnswer }}>
      <section
        aria-label={
          themeId === "cat-mouse"
            ? `مطاردة ${heroName} الفأر و${villain.name} القط`
            : `معركة ${selectedHeroLabel} و${theme.villainName}`
        }
        data-testid="battle-arena"
        className="rafiq-battle-strip tactile-card no-print relative z-10 overflow-visible rounded-2xl px-2.5 py-2.5 sm:px-4"
        style={{
          background: `linear-gradient(180deg, ${theme.skyFrom} 0%, ${theme.skyTo} 100%)`,
        }}
      >
        {/* خط أرضية المسار الكرتوني + نجوم خلفية خفيفة */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-3 bottom-1.5 h-2 rounded-full opacity-45"
          style={{
            backgroundImage: `repeating-linear-gradient(90deg, ${theme.trackColor} 0 12px, transparent 12px 20px)`,
          }}
        />
        {/* شريط مطاردة صغير ثابت فوق السؤال: البطل على طرف،
            المنافس على الطرف التاني، وشريطا الدم بينهم —
            الجري والخبطة ونجوم الدوخة كلها جوّه الشريط. */}
        <div className="relative flex items-center gap-2 sm:gap-3">
          <div
            ref={heroRef}
            className={`rafiq-battle-hero relative z-30 w-12 shrink-0 sm:w-20 lg:w-24 ${state.won && fallen ? "chase-victory" : ""}`}
            aria-hidden="true"
          >
            {mouseDizzy && <DizzyStars />}
            {mouseDizzy && (
              <span className="pointer-events-none absolute -top-5 left-1/2 z-40 -translate-x-1/2 rounded-full bg-[#C93B3B] px-1.5 py-0.5 text-[10px] font-extrabold text-white shadow-sm">
                -{villain.hitDamage}
              </span>
            )}
            <div data-flip className="relative">
              <RunEffects side="hero" />
              {renderHeroFighter()}
              <span
                aria-hidden="true"
                className="pointer-events-none mx-auto -mt-1 block h-1.5 w-3/4 rounded-full bg-black/10 blur-[1px]"
              />
            </div>
          </div>

          <div className="relative z-0 min-w-0 flex-1">
            <div className="mb-1 flex flex-wrap items-center justify-between gap-1.5">
              <div className="flex min-w-0 items-center gap-1.5">
                <PawPrint className="hidden h-3.5 w-3.5 shrink-0 text-[#C44A20] sm:block" aria-hidden="true" />
                <h2 className="whitespace-nowrap text-[11px] font-extrabold text-[#1F242B] sm:text-sm">
                  {themeId === "cat-mouse" ? (
                    <>مطاردة {heroName} و{villain.name}</>
                  ) : (
                    <>معركة {selectedHeroLabel} و{theme.villainName}</>
                  )}
                </h2>
                <span
                  className="hidden whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-extrabold text-white sm:inline-block"
                  style={{ background: themeId === "cat-mouse" ? villain.color : theme.villainColor }}
                >
                  {themeId === "cat-mouse" ? villain.title : theme.label}
                </span>
                <NewBadge featureId="cat-mouse-chase" />
              </div>
              <div className="rafiq-battle-picker flex items-center gap-1" role="group" aria-label="اختر شخصيات المعركة">
                {BATTLE_THEMES.map((t) => {
                  const active = t.id === themeId;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setTheme(t.id)}
                      aria-pressed={active}
                      title={t.label}
                      aria-label={`اختيار ${t.label}`}
                      className={`h-9 min-w-9 rounded-full px-1.5 text-[11px] font-extrabold transition-all cursor-pointer inline-flex items-center gap-0.5 ${
                        active
                          ? "bg-[#1F242B] text-white shadow-xs scale-105"
                          : "bg-white/75 text-[#5C6370] border border-[#E4D9C8] hover:border-[#1F242B]/40"
                      }`}
                    >
                      <span>{t.heroEmoji}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="flex items-start gap-2 sm:gap-4">
              <HpBar label={heroName} displayLabel={themeId === "cat-mouse" ? heroName : selectedHeroLabel} hp={state.rafiqHp} max={RAFIQ_MAX_HP} color={theme.heroColor} hurt={mouseDizzy} />
              <HpBar label={villain.name} displayLabel={themeId === "cat-mouse" ? villain.name : theme.villainName} hp={state.villainHp} max={state.villainMaxHp} color={theme.villainColor} hurt={catDizzy} />
            </div>
          </div>

          <div
            ref={foeRef}
            aria-hidden="true"
            className={`rafiq-battle-foe relative z-20 shrink-0 ${villain.tier >= 3 ? "w-14 sm:w-24 lg:w-28" : "w-12 sm:w-20 lg:w-24"}`}
            style={{
              transform: fallen ? "rotate(-72deg) translateY(8px)" : undefined,
              transformOrigin: "50% 92%",
              opacity: fallen ? 0.6 : undefined,
              transition: fallen ? "transform 0.45s ease-in, opacity 0.45s ease-in" : undefined,
            }}
          >
            {catDizzy && !state.won && <DizzyStars />}
            {catDizzy && (
              <span className="pointer-events-none absolute -top-5 left-1/2 z-40 -translate-x-1/2 rounded-full bg-[#146B5E] px-1.5 py-0.5 text-[10px] font-extrabold text-white shadow-sm">
                -{RAFIQ_HIT_DAMAGE} 💥
              </span>
            )}
            <div data-flip className="relative">
              <RunEffects side="foe" />
              {renderFoeFighter()}
              <span
                aria-hidden="true"
                className="pointer-events-none mx-auto -mt-1 block h-1.5 w-3/4 rounded-full bg-black/10 blur-[1px]"
              />
            </div>
          </div>
        </div>

        {state.won ? (
          <div className="absolute inset-x-0 -bottom-3 z-40 flex justify-center">
            <span className="inline-flex flex-wrap items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-[#146B5E] px-3 py-1 text-[12px] font-extrabold text-white shadow-md sm:text-[13px]">
              <Sparkles className="h-3.5 w-3.5" /> كسبت المعركة يا بطل! وقع {themeId === "cat-mouse" ? villain.name : theme.villainName}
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
              {themeId === "cat-mouse" ? `${heroName} الفأر` : selectedHeroLabel} قام تاني! كمّل يا بطل
            </span>
          </div>
        ) : null}
      </section>
      {children}
    </BattleContext.Provider>
  );
}
