"use client";

import React from "react";
import type { BattleThemeId } from "@/lib/game-characters";
import type { NonRetroStudentTheme } from "./ThemedRafiqArt";
import { OUTFIT_PALETTES } from "./ThemedRafiqArt";

export interface FighterArtProps {
  girl?: boolean;
  crown?: boolean;
  dizzy?: boolean;
  dead?: boolean;
  laughing?: boolean;
  accentColor?: string;
}

export function KnightArt({ girl, crown, dizzy }: FighterArtProps) {
  const armor = girl ? "#5E86D6" : "#3E6CC4";
  const silver = "#E5EDF7";
  const gold = "#F2B705";
  return (
    <svg viewBox="0 0 220 180" className="chase-idle block h-full w-full overflow-visible" aria-hidden="true" focusable={false}>
      {/* رداء طائر */}
      <path d="M142 80 Q198 88 206 132 Q170 138 142 124 Z" fill="#C44A20" />
      <g data-leg="back" style={{ transformBox: "fill-box", transformOrigin: "50% 8%" }}>
        <path d="M138 130 L144 158" stroke="#2B4E93" strokeWidth="14" strokeLinecap="round" />
        <ellipse cx="136" cy="164" rx="17" ry="7.5" fill="#1F242B" />
      </g>
      <path d="M144 102 Q166 112 170 130" stroke="#2B4E93" strokeWidth="11" fill="none" strokeLinecap="round" />
      {/* الجسم والدرع */}
      <rect x="86" y="72" width="70" height="68" rx="26" fill={armor} stroke="#24427D" strokeWidth="3" />
      <path d="M102 84 H140 V120 L121 132 L102 120 Z" fill={silver} />
      <path d="M121 90 v28 M108 104 h26" stroke={gold} strokeWidth="5" strokeLinecap="round" />
      <g data-leg="front" style={{ transformBox: "fill-box", transformOrigin: "50% 8%" }}>
        <path d="M100 132 L96 158" stroke={armor} strokeWidth="14" strokeLinecap="round" />
        <ellipse cx="88" cy="164" rx="17" ry="7.5" fill="#1F242B" />
      </g>
      {/* الخوذة والوجه */}
      <circle cx="88" cy="58" r="36" fill={silver} stroke="#8EA4C8" strokeWidth="3" />
      <rect x="52" y="48" width="44" height="24" rx="10" fill="#FFE0C2" />
      {dizzy ? (
        <g stroke="#1F242B" strokeWidth="4.5" strokeLinecap="round">
          <path d="M62 55 l11 11 M73 55 L62 66" />
        </g>
      ) : (
        <g>
          <circle cx="67" cy="59" r="5" fill="#1F242B" />
          <circle cx="65" cy="57" r="1.8" fill="#FFFDF9" />
          <path d="M58 68 Q67 74 78 68" stroke="#C44A20" strokeWidth="3.2" fill="none" strokeLinecap="round" />
        </g>
      )}
      {crown ? (
        <path d="M58 30 L52 6 L74 20 L88 2 L102 20 L124 6 L118 30 Z" fill={gold} stroke="#D99A06" strokeWidth="3" />
      ) : (
        <path d="M92 22 Q114 4 128 24 Q108 32 92 28 Z" fill={girl ? "#E56B8C" : "#C44A20"} />
      )}
      {/* سيف الفارس الخشبي/المضيء */}
      <g data-hammer style={{ transformBox: "fill-box", transformOrigin: "88% 92%" }}>
        <path d="M68 96 L28 32" stroke={gold} strokeWidth="9" strokeLinecap="round" />
        <path d="M68 96 L28 32" stroke="#FFFDF9" strokeWidth="4" strokeLinecap="round" />
        <path d="M48 84 L74 68" stroke={gold} strokeWidth="7" strokeLinecap="round" />
      </g>
      <circle cx="70" cy="96" r="9" fill="#FFE0C2" />
    </svg>
  );
}

export function DragonArt({ dizzy, dead, laughing }: FighterArtProps) {
  const green = "#C44A20";
  const dark = "#8E3112";
  const belly = "#FCD37F";
  const hurt = dizzy || dead;
  return (
    <svg viewBox="0 0 220 180" className="chase-idle block h-full w-full overflow-visible" aria-hidden="true" focusable={false}>
      {/* الجناح */}
      <path d="M84 82 Q24 22 14 78 Q42 86 58 104 Q72 90 84 96 Z" fill="#F2B705" stroke={dark} strokeWidth="3" />
      <path d="M60 128 Q14 134 12 96" stroke={green} strokeWidth="14" fill="none" strokeLinecap="round" />
      <g data-leg="back" style={{ transformBox: "fill-box", transformOrigin: "50% 8%" }}>
        <path d="M84 134 L80 158" stroke={dark} strokeWidth="15" strokeLinecap="round" />
        <ellipse cx="90" cy="164" rx="18" ry="8" fill={dark} />
      </g>
      <ellipse cx="108" cy="108" rx="52" ry="42" fill={green} />
      <ellipse cx="122" cy="120" rx="30" ry="26" fill={belly} />
      <g data-leg="front" style={{ transformBox: "fill-box", transformOrigin: "50% 8%" }}>
        <path d="M128 136 L134 158" stroke={green} strokeWidth="15" strokeLinecap="round" />
        <ellipse cx="144" cy="164" rx="18" ry="8" fill={green} />
      </g>
      {/* الرأس والقرون */}
      <path d="M122 36 L110 8 L138 28 Z M162 34 L172 6 L180 34 Z" fill={belly} stroke={dark} strokeWidth="2.5" />
      <circle cx="148" cy="68" r="39" fill={green} />
      <ellipse cx="180" cy="84" rx="28" ry="18" fill={green} />
      <g data-bump style={{ transformBox: "fill-box", transformOrigin: "50% 100%", transform: "scale(0)" }}>
        <ellipse cx="142" cy="22" rx="15" ry="17" fill="#E58CA2" />
      </g>
      {hurt ? (
        <g stroke="#1F242B" strokeWidth="5" strokeLinecap="round">
          <path d="M128 56 l14 14 M142 56 L128 70" />
          <path d="M158 56 l14 14 M172 56 L158 70" />
        </g>
      ) : (
        <g>
          <circle cx="136" cy="64" r="10" fill="#FFFDF9" />
          <circle cx="164" cy="64" r="10" fill="#FFFDF9" />
          <circle cx="140" cy="65" r="4.5" fill="#1F242B" />
          <circle cx="168" cy="65" r="4.5" fill="#1F242B" />
        </g>
      )}
      {laughing && !hurt && (
        <path d="M196 86 Q216 74 218 92 Q204 100 194 92 Z" fill="#F2B705" />
      )}
      <g data-paw style={{ transformBox: "fill-box", transformOrigin: "12% 18%" }}>
        <path d="M144 104 Q170 112 182 132" stroke={green} strokeWidth="14" fill="none" strokeLinecap="round" />
        <circle cx="184" cy="134" r="11" fill={belly} />
      </g>
    </svg>
  );
}

export function AstroArt({ girl, crown, dizzy }: FighterArtProps) {
  const accent = girl ? "#E56B8C" : "#2457A7";
  return (
    <svg viewBox="0 0 220 180" className="chase-idle block h-full w-full overflow-visible" aria-hidden="true" focusable={false}>
      {/* حقيبة الدفع الصاروخية */}
      <rect x="148" y="72" width="32" height="58" rx="12" fill="#94A3B8" stroke="#475569" strokeWidth="3" />
      <path d="M158 130 L152 150 L166 140 L176 150 L172 130 Z" fill="#F2B705" />
      <g data-leg="back" style={{ transformBox: "fill-box", transformOrigin: "50% 8%" }}>
        <path d="M134 134 L140 158" stroke="#CBD5E1" strokeWidth="15" strokeLinecap="round" />
        <ellipse cx="132" cy="164" rx="17" ry="8" fill={accent} />
      </g>
      <rect x="86" y="76" width="66" height="62" rx="26" fill="#FFFFFF" stroke="#94A3B8" strokeWidth="3" />
      <rect x="100" y="92" width="34" height="22" rx="6" fill={accent} />
      <circle cx="110" cy="103" r="4" fill="#F2B705" />
      <circle cx="124" cy="103" r="4" fill="#5EEAD4" />
      <g data-leg="front" style={{ transformBox: "fill-box", transformOrigin: "50% 8%" }}>
        <path d="M102 134 L98 158" stroke="#F8FAFC" strokeWidth="15" strokeLinecap="round" />
        <ellipse cx="90" cy="164" rx="17" ry="8" fill={accent} />
      </g>
      {/* خوذة الفضاء */}
      <circle cx="88" cy="56" r="42" fill="#FFFFFF" stroke="#94A3B8" strokeWidth="3.5" />
      <ellipse cx="80" cy="58" rx="28" ry="24" fill="#1E293B" />
      <path d="M62 44 Q74 36 90 42" stroke="#7FC4E8" strokeWidth="4" fill="none" strokeLinecap="round" opacity="0.7" />
      {dizzy ? (
        <g stroke="#F2B705" strokeWidth="4" strokeLinecap="round">
          <path d="M66 52 l10 10 M76 52 L66 62" />
        </g>
      ) : (
        <g>
          <circle cx="72" cy="58" r="4.5" fill="#7FC4E8" />
          <path d="M66 68 Q75 74 84 68" stroke="#7FC4E8" strokeWidth="3" fill="none" strokeLinecap="round" />
        </g>
      )}
      {crown && <path d="M58 18 L52 -4 L74 10 L88 -8 L102 10 L124 -4 L118 18 Z" fill="#F2B705" />}
      {/* عصا الليزر النجمية */}
      <g data-hammer style={{ transformBox: "fill-box", transformOrigin: "88% 92%" }}>
        <path d="M68 96 L28 34" stroke={accent} strokeWidth="9" strokeLinecap="round" />
        <circle cx="24" cy="30" r="14" fill="#F2B705" stroke="#C44A20" strokeWidth="3" />
      </g>
      <circle cx="70" cy="96" r="9" fill={accent} />
    </svg>
  );
}

export function AlienArt({ dizzy, dead }: FighterArtProps) {
  const purple = "#7A4FB5";
  const lime = "#84CC16";
  const hurt = dizzy || dead;
  return (
    <svg viewBox="0 0 220 180" className="chase-idle block h-full w-full overflow-visible" aria-hidden="true" focusable={false}>
      {/* هوائيات */}
      <path d="M126 30 L114 8 M160 30 L174 8" stroke={purple} strokeWidth="6" strokeLinecap="round" />
      <circle cx="114" cy="8" r="7" fill={lime} />
      <circle cx="174" cy="8" r="7" fill={lime} />
      <g data-leg="back" style={{ transformBox: "fill-box", transformOrigin: "50% 8%" }}>
        <path d="M96 132 L90 158" stroke="#5E3A8C" strokeWidth="14" strokeLinecap="round" />
        <ellipse cx="98" cy="164" rx="16" ry="8" fill="#5E3A8C" />
      </g>
      <ellipse cx="128" cy="104" rx="50" ry="44" fill={purple} />
      <ellipse cx="142" cy="116" rx="28" ry="26" fill="#C4B5FD" />
      <g data-leg="front" style={{ transformBox: "fill-box", transformOrigin: "50% 8%" }}>
        <path d="M140 132 L146 158" stroke={purple} strokeWidth="14" strokeLinecap="round" />
        <ellipse cx="154" cy="164" rx="16" ry="8" fill={purple} />
      </g>
      <circle cx="146" cy="64" r="38" fill={purple} />
      <g data-bump style={{ transformBox: "fill-box", transformOrigin: "50% 100%", transform: "scale(0)" }}>
        <ellipse cx="144" cy="18" rx="15" ry="17" fill="#E58CA2" />
      </g>
      {hurt ? (
        <g stroke="#FFFDF9" strokeWidth="5" strokeLinecap="round">
          <path d="M126 52 l14 14 M140 52 L126 66" />
          <path d="M154 52 l14 14 M168 52 L154 66" />
        </g>
      ) : (
        <g>
          <circle cx="132" cy="60" r="11" fill={lime} />
          <circle cx="156" cy="54" r="9" fill={lime} />
          <circle cx="174" cy="64" r="10" fill={lime} />
          <circle cx="134" cy="60" r="4" fill="#1F242B" />
          <circle cx="158" cy="54" r="3.5" fill="#1F242B" />
          <circle cx="176" cy="64" r="4" fill="#1F242B" />
        </g>
      )}
      <path d="M142 84 Q162 96 180 84" stroke={lime} strokeWidth="4.5" fill="none" strokeLinecap="round" />
      <g data-paw style={{ transformBox: "fill-box", transformOrigin: "12% 18%" }}>
        <path d="M144 102 Q172 110 184 132" stroke={purple} strokeWidth="13" fill="none" strokeLinecap="round" />
        <circle cx="186" cy="134" r="10" fill={lime} />
      </g>
    </svg>
  );
}

export function SuperHeroArt({ girl, crown, dizzy }: FighterArtProps) {
  const suit = girl ? "#E56B8C" : "#C44A20";
  const cape = "#F2B705";
  return (
    <svg viewBox="0 0 220 180" className="chase-idle block h-full w-full overflow-visible" aria-hidden="true" focusable={false}>
      <path d="M138 78 Q206 72 212 126 Q174 134 140 120 Z" fill={cape} />
      <g data-leg="back" style={{ transformBox: "fill-box", transformOrigin: "50% 8%" }}>
        <path d="M136 132 L142 158" stroke="#2457A7" strokeWidth="14" strokeLinecap="round" />
        <ellipse cx="134" cy="164" rx="17" ry="8" fill={suit} />
      </g>
      <rect x="86" y="74" width="66" height="64" rx="26" fill={suit} />
      <path d="M120 84 l8 14 h-9 l6 16 l-14 -18 h8 z" fill={cape} />
      <g data-leg="front" style={{ transformBox: "fill-box", transformOrigin: "50% 8%" }}>
        <path d="M102 132 L98 158" stroke="#2457A7" strokeWidth="14" strokeLinecap="round" />
        <ellipse cx="90" cy="164" rx="17" ry="8" fill={suit} />
      </g>
      <circle cx="86" cy="56" r="35" fill="#FFD8B8" />
      <path d="M54 44 Q86 24 118 44 Q112 22 86 20 Q60 22 54 44 Z" fill="#1F242B" />
      <rect x="52" y="46" width="52" height="18" rx="9" fill="#2457A7" />
      {dizzy ? (
        <path d="M62 50 l10 10 M72 50 L62 60" stroke="#FFFDF9" strokeWidth="4" strokeLinecap="round" />
      ) : (
        <circle cx="67" cy="55" r="4.5" fill="#FFFDF9" />
      )}
      <path d="M62 72 Q72 80 84 72" stroke="#C44A20" strokeWidth="3.5" fill="none" strokeLinecap="round" />
      {crown && <path d="M58 22 L52 0 L74 14 L86 -4 L98 14 L120 0 L114 22 Z" fill={cape} />}
      <g data-hammer style={{ transformBox: "fill-box", transformOrigin: "88% 92%" }}>
        <path d="M68 96 L28 38" stroke="#2457A7" strokeWidth="10" strokeLinecap="round" />
        <circle cx="26" cy="34" r="16" fill={cape} stroke={suit} strokeWidth="4" />
      </g>
      <circle cx="70" cy="96" r="9" fill="#FFD8B8" />
    </svg>
  );
}

export function RobotArt({ dizzy, dead }: FighterArtProps) {
  const metal = "#64748B";
  const dark = "#334155";
  const hurt = dizzy || dead;
  return (
    <svg viewBox="0 0 220 180" className="chase-idle block h-full w-full overflow-visible" aria-hidden="true" focusable={false}>
      <path d="M146 28 V10" stroke={dark} strokeWidth="6" strokeLinecap="round" />
      <circle cx="146" cy="8" r="7" fill="#EF4444" />
      <g data-leg="back" style={{ transformBox: "fill-box", transformOrigin: "50% 8%" }}>
        <path d="M96 134 L92 158" stroke={dark} strokeWidth="15" strokeLinecap="round" />
        <rect x="78" y="156" width="28" height="14" rx="6" fill={dark} />
      </g>
      <rect x="86" y="76" width="84" height="62" rx="16" fill={metal} stroke={dark} strokeWidth="3" />
      <rect x="104" y="92" width="48" height="28" rx="8" fill="#0F172A" />
      <path d="M110 106 L120 98 L128 112 L138 100 L146 106" stroke="#38BDF8" strokeWidth="3.5" fill="none" strokeLinecap="round" />
      <g data-leg="front" style={{ transformBox: "fill-box", transformOrigin: "50% 8%" }}>
        <path d="M142 134 L148 158" stroke={metal} strokeWidth="15" strokeLinecap="round" />
        <rect x="134" y="156" width="28" height="14" rx="6" fill={dark} />
      </g>
      <rect x="112" y="28" width="68" height="52" rx="14" fill={metal} stroke={dark} strokeWidth="3" />
      <g data-bump style={{ transformBox: "fill-box", transformOrigin: "50% 100%", transform: "scale(0)" }}>
        <ellipse cx="146" cy="18" rx="15" ry="17" fill="#E58CA2" />
      </g>
      {hurt ? (
        <g stroke="#EF4444" strokeWidth="4.5" strokeLinecap="round">
          <path d="M126 44 l12 12 M138 44 L126 56" />
          <path d="M154 44 l12 12 M166 44 L154 56" />
        </g>
      ) : (
        <g>
          <rect x="124" y="42" width="16" height="14" rx="4" fill="#FDE047" />
          <rect x="152" y="42" width="16" height="14" rx="4" fill="#FDE047" />
        </g>
      )}
      <rect x="128" y="64" width="38" height="8" rx="4" fill="#0F172A" />
      <g data-paw style={{ transformBox: "fill-box", transformOrigin: "12% 18%" }}>
        <path d="M148 102 Q176 112 186 132" stroke={metal} strokeWidth="14" fill="none" strokeLinecap="round" />
        <circle cx="188" cy="134" r="11" fill={dark} />
      </g>
    </svg>
  );
}

export function ExplorerArt({ girl, crown, dizzy }: FighterArtProps) {
  const vest = "#D99A06";
  return (
    <svg viewBox="0 0 220 180" className="chase-idle block h-full w-full overflow-visible" aria-hidden="true" focusable={false}>
      <g data-leg="back" style={{ transformBox: "fill-box", transformOrigin: "50% 8%" }}>
        <path d="M134 134 L140 158" stroke="#7A5A12" strokeWidth="14" strokeLinecap="round" />
        <ellipse cx="132" cy="164" rx="17" ry="8" fill="#5C4018" />
      </g>
      <rect x="86" y="76" width="66" height="62" rx="24" fill={vest} stroke="#8A5A2B" strokeWidth="3" />
      <path d="M104 78 v58 M134 78 v58" stroke="#146B5E" strokeWidth="8" />
      <g data-leg="front" style={{ transformBox: "fill-box", transformOrigin: "50% 8%" }}>
        <path d="M102 134 L98 158" stroke="#9A6B16" strokeWidth="14" strokeLinecap="round" />
        <ellipse cx="90" cy="164" rx="17" ry="8" fill="#5C4018" />
      </g>
      <circle cx="88" cy="58" r="35" fill="#FFD8B8" />
      {dizzy ? (
        <path d="M64 52 l10 10 M74 52 L64 62" stroke="#1F242B" strokeWidth="4" strokeLinecap="round" />
      ) : (
        <circle cx="69" cy="58" r="5" fill="#1F242B" />
      )}
      <path d="M62 72 Q72 80 82 72" stroke="#8A5A2B" strokeWidth="3.5" fill="none" strokeLinecap="round" />
      {/* قبعة المستكشف */}
      {crown ? (
        <path d="M58 24 L52 2 L74 16 L88 -2 L102 16 L124 2 L118 24 Z" fill="#F2B705" />
      ) : (
        <g>
          <ellipse cx="88" cy="36" rx="52" ry="11" fill={girl ? "#146B5E" : "#8A5A2B"} />
          <path d="M58 36 Q64 12 88 12 Q112 12 118 36 Z" fill={girl ? "#198575" : "#B07A3F"} />
        </g>
      )}
      <g data-hammer style={{ transformBox: "fill-box", transformOrigin: "88% 92%" }}>
        <path d="M68 96 L30 36" stroke="#146B5E" strokeWidth="9" strokeLinecap="round" />
        <circle cx="28" cy="34" r="15" fill="#FFFDF9" stroke="#C44A20" strokeWidth="4" />
      </g>
      <circle cx="70" cy="96" r="9" fill="#FFD8B8" />
    </svg>
  );
}

export function DinoArt({ dizzy, dead }: FighterArtProps) {
  const green = "#146B5E";
  const lime = "#84CC16";
  const hurt = dizzy || dead;
  return (
    <svg viewBox="0 0 220 180" className="chase-idle block h-full w-full overflow-visible" aria-hidden="true" focusable={false}>
      <path d="M62 126 Q14 128 8 92 L58 106 Z" fill={green} />
      <g data-leg="back" style={{ transformBox: "fill-box", transformOrigin: "50% 8%" }}>
        <path d="M84 134 L80 158" stroke="#0F4E45" strokeWidth="15" strokeLinecap="round" />
        <ellipse cx="90" cy="164" rx="18" ry="8" fill="#0F4E45" />
      </g>
      <ellipse cx="106" cy="108" rx="54" ry="42" fill={green} />
      <ellipse cx="122" cy="122" rx="30" ry="25" fill="#D9F99D" />
      {/* أشواك الظهر */}
      <path d="M68 68 L80 50 L92 64 L106 46 L118 62" fill={lime} stroke={green} strokeWidth="2.5" strokeLinejoin="round" />
      <g data-leg="front" style={{ transformBox: "fill-box", transformOrigin: "50% 8%" }}>
        <path d="M128 136 L134 158" stroke={green} strokeWidth="15" strokeLinecap="round" />
        <ellipse cx="144" cy="164" rx="18" ry="8" fill={green} />
      </g>
      <circle cx="148" cy="64" r="38" fill={green} />
      <ellipse cx="182" cy="78" rx="26" ry="18" fill={green} />
      <g data-bump style={{ transformBox: "fill-box", transformOrigin: "50% 100%", transform: "scale(0)" }}>
        <ellipse cx="144" cy="18" rx="15" ry="17" fill="#E58CA2" />
      </g>
      {hurt ? (
        <g stroke="#FFFDF9" strokeWidth="5" strokeLinecap="round">
          <path d="M128 50 l14 14 M142 50 L128 64" />
          <path d="M158 50 l14 14 M172 50 L158 64" />
        </g>
      ) : (
        <g>
          <circle cx="142" cy="56" r="10" fill="#FFFDF9" />
          <circle cx="168" cy="56" r="10" fill="#FFFDF9" />
          <circle cx="146" cy="57" r="4.5" fill="#1F242B" />
          <circle cx="172" cy="57" r="4.5" fill="#1F242B" />
        </g>
      )}
      <path d="M160 88 Q182 98 202 88" stroke="#FFFDF9" strokeWidth="4" fill="none" strokeLinecap="round" />
      <g data-paw style={{ transformBox: "fill-box", transformOrigin: "12% 18%" }}>
        <path d="M144 104 Q168 110 176 126" stroke={green} strokeWidth="12" fill="none" strokeLinecap="round" />
        <circle cx="178" cy="128" r="9" fill={lime} />
      </g>
    </svg>
  );
}

/** معاينة أي ثنائي شخصيات في صالة الألعاب أو اختيار الشخصيات. */
export function ThemePairPreview({ themeId, girl }: { themeId: BattleThemeId; girl?: boolean }) {
  return (
    <div className="flex items-center justify-center gap-2 h-16">
      <div className="w-16 h-16">
        {themeId === "knight-dragon" ? (
          <KnightArt girl={girl} />
        ) : themeId === "astronaut-alien" ? (
          <AstroArt girl={girl} />
        ) : themeId === "hero-robot" ? (
          <SuperHeroArt girl={girl} />
        ) : themeId === "explorer-dino" ? (
          <ExplorerArt girl={girl} />
        ) : (
          <svg viewBox="0 0 220 180" className="block h-full w-full" aria-hidden="true">
            <circle cx="110" cy="40" r="24" fill="#F2A7B8" />
            <circle cx="80" cy="74" r="36" fill="#A9BCC9" />
            <ellipse cx="122" cy="108" rx="46" ry="38" fill="#A9BCC9" />
            <path d="M90 78 Q122 66 154 82 Q158 106 148 128 Q122 114 94 126 Z" fill="#146B5E" />
            <circle cx="64" cy="72" r="5.5" fill="#1F242B" />
            <circle cx="32" cy="84" r="7" fill="#E56B8C" />
          </svg>
        )}
      </div>
      <span className="text-xs font-extrabold text-[#9A6B16]">VS</span>
      <div className="w-16 h-16">
        {themeId === "knight-dragon" ? (
          <DragonArt />
        ) : themeId === "astronaut-alien" ? (
          <AlienArt />
        ) : themeId === "hero-robot" ? (
          <RobotArt />
        ) : themeId === "explorer-dino" ? (
          <DinoArt />
        ) : (
          <svg viewBox="0 0 220 180" className="block h-full w-full" aria-hidden="true">
            <path d="M110 46 L104 12 L138 30 Z M164 44 L178 10 L182 40 Z" fill="#2457A7" />
            <ellipse cx="110" cy="108" rx="50" ry="40" fill="#2457A7" />
            <circle cx="144" cy="70" r="38" fill="#2457A7" />
            <ellipse cx="170" cy="88" rx="22" ry="15" fill="#FFF3D6" />
            <ellipse cx="134" cy="68" rx="8" ry="10" fill="#FFFDF9" />
            <ellipse cx="164" cy="68" rx="8" ry="10" fill="#FFFDF9" />
            <circle cx="136" cy="70" r="4" fill="#1F242B" />
            <circle cx="166" cy="70" r="4" fill="#1F242B" />
          </svg>
        )}
      </div>
    </div>
  );
}

/**
 * Full-body chase hero for cartoon & anime student themes:
 * faces left toward Meshret, includes WAAPI-animated [data-leg] and [data-hammer],
 * distinguishes boy (curly/spiky hair) vs girl (twin braids + pink bows),
 * and reflects the equipped crown & black/green football jersey.
 */
export function ThemedBattleHeroArt({
  studentTheme,
  girl,
  crown,
  dizzy,
  outfit,
}: FighterArtProps & { studentTheme: NonRetroStudentTheme; outfit?: string }) {
  const isAnime = studentTheme === "anime";
  const ink = isAnime ? "#261E42" : "#241C2B";
  const sw = isAnime ? 2.6 : 4.2;
  const skin = isAnime ? "#F7C39B" : "#F3B078";
  const hair = isAnime ? (girl ? "#5B3228" : "#3E2620") : "#5C3118";
  const isBall = outfit === "outfit-ball";
  const shirt = isBall
    ? OUTFIT_PALETTES["outfit-ball"].base
    : isAnime
      ? girl
        ? "#3B3478"
        : "#2C356B"
      : "#2575FC";
  const accent = isBall
    ? OUTFIT_PALETTES["outfit-ball"].trim
    : isAnime
      ? "#FBBF24"
      : "#FFD43B";

  return (
    <svg
      viewBox="0 0 220 180"
      className="chase-idle block h-full w-full overflow-visible"
      aria-hidden="true"
      focusable={false}
      data-battle-hero-theme={studentTheme}
      data-battle-hero-gender={girl ? "girl" : "boy"}
    >
      {/* Back leg */}
      <g data-leg="back" style={{ transformBox: "fill-box", transformOrigin: "50% 8%" }}>
        <path d="M132 130 L138 156" stroke={isAnime ? "#1E1B3A" : "#1A56C4"} strokeWidth="14" strokeLinecap="round" />
        <ellipse cx="130" cy="162" rx="16" ry="7.5" fill={ink} />
      </g>

      {/* Girl back braids swaying behind */}
      {girl && (
        <g stroke={ink} strokeWidth={sw * 0.85} strokeLinejoin="round">
          <path d="M120 76 Q146 92 142 116 Q132 112 124 98 Z" fill={hair} />
          <circle cx="141" cy="112" r="5" fill="#EC4899" />
        </g>
      )}

      {/* Body / Torso */}
      <rect
        x="88"
        y="80"
        width="62"
        height="58"
        rx={isAnime ? 20 : 26}
        fill={shirt}
        stroke={ink}
        strokeWidth={sw}
      />
      {isBall ? (
        <g>
          <path d="M104 82 V136 M134 82 V136" stroke={OUTFIT_PALETTES["outfit-ball"].stripe} strokeWidth="6" />
          <path d="M100 82 Q119 94 138 82" stroke={accent} strokeWidth="5" fill="none" strokeLinecap="round" />
        </g>
      ) : isAnime ? (
        <g>
          <path d="M106 82 L118 106 L130 82 Z" fill="#FFFFFF" stroke={ink} strokeWidth="2" />
          <polygon points="115,90 121,90 122,114 118,120 114,114" fill={girl ? "#EC4899" : "#0D9488"} />
        </g>
      ) : (
        <polygon
          points="118,94 122,104 133,105 125,112 127,123 118,117 109,123 111,112 103,105 114,104"
          fill={accent}
          stroke={ink}
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
      )}

      {/* Front leg */}
      <g data-leg="front" style={{ transformBox: "fill-box", transformOrigin: "50% 8%" }}>
        <path d="M102 130 L98 156" stroke={isAnime ? "#2C356B" : "#2575FC"} strokeWidth="14" strokeLinecap="round" />
        <ellipse cx="90" cy="162" rx="16" ry="7.5" fill={ink} />
      </g>

      {/* Head */}
      {isAnime ? (
        <path
          d="M58 58 C58 24 128 24 128 58 C128 84 108 98 92 100 C76 98 58 84 58 58 Z"
          fill={skin}
          stroke={ink}
          strokeWidth={sw}
        />
      ) : (
        <circle cx="92" cy="58" r="37" fill={skin} stroke={ink} strokeWidth={sw} />
      )}

      {/* Rosy cheek */}
      <ellipse cx="82" cy="70" rx="7" ry="4.5" fill="#FF7E93" opacity="0.65" />

      {/* Face (facing left toward villain) */}
      {dizzy ? (
        <g stroke={ink} strokeWidth="4.2" strokeLinecap="round">
          <path d="M68 50 l12 12 M80 50 L68 62" />
          <path d="M66 76 Q76 68 86 76" fill="none" />
        </g>
      ) : isAnime ? (
        <g>
          <ellipse cx="74" cy="57" rx="8" ry="10" fill="#FFFFFF" />
          <ellipse cx="73" cy="58" rx="6" ry="8" fill={girl ? "#7E3F98" : "#7A4222"} />
          <circle cx="71" cy="54" r="2.6" fill="#FFFFFF" />
          <path d="M64 51 Q74 44 83 52" stroke={ink} strokeWidth="3.8" fill="none" strokeLinecap="round" />
          <path d="M66 74 Q76 82 86 73" stroke={ink} strokeWidth="2.8" fill="none" strokeLinecap="round" />
        </g>
      ) : (
        <g>
          <ellipse cx="74" cy="56" rx="9" ry="10.5" fill="#FFFFFF" stroke={ink} strokeWidth="3.4" />
          <circle cx="71" cy="57" r="4.8" fill={ink} />
          <circle cx="69" cy="54" r="2" fill="#FFFFFF" />
          <path d="M65 73 Q76 83 88 73" stroke={ink} strokeWidth="3.6" fill="none" strokeLinecap="round" />
        </g>
      )}

      {/* Hair — Boy curly/spiky vs Girl bangs + front braid */}
      {girl ? (
        <g stroke={ink} strokeWidth={sw} strokeLinejoin="round">
          <path
            d={
              isAnime
                ? "M54 54 C54 20 128 18 130 56 C118 38 98 34 74 36 C64 40 58 46 54 54 Z"
                : "M54 56 C52 22 128 20 130 58 C118 40 94 36 72 38 C62 42 56 48 54 56 Z"
            }
            fill={hair}
          />
          <path d="M108 72 Q122 88 118 112 Q108 110 104 92 Z" fill={hair} />
          <path d="M116 108 L106 103 L108 113 Z M116 108 L126 103 L124 113 Z" fill="#EC4899" />
        </g>
      ) : isAnime ? (
        <path
          d="M54 56 L50 38 L66 30 L74 16 L90 24 L106 14 L116 28 L132 26 L132 46 L136 58 L122 44 L106 38 L92 44 L76 38 L62 48 Z"
          fill={hair}
          stroke={ink}
          strokeWidth={sw}
          strokeLinejoin="round"
        />
      ) : (
        <path
          d="M56 54 C52 38 62 24 76 24 C80 12 98 10 106 20 C118 14 134 26 128 42 C136 48 134 60 124 64 C116 44 96 36 76 38 C66 40 60 46 56 54 Z"
          fill={hair}
          stroke={ink}
          strokeWidth={sw}
          strokeLinejoin="round"
        />
      )}

      {/* Crown if equipped */}
      {crown && (
        <path
          d="M66 26 L60 4 L80 18 L94 0 L108 18 L128 4 L122 26 Z"
          fill="#F2B705"
          stroke="#D99A06"
          strokeWidth="3"
          strokeLinejoin="round"
        />
      )}

      {/* Hammer / Star Baton animated by WAAPI [data-hammer] */}
      <g data-hammer style={{ transformBox: "fill-box", transformOrigin: "88% 92%" }}>
        <path d="M74 96 L32 38" stroke={isAnime ? "#6240D9" : "#D94A08"} strokeWidth="8.5" strokeLinecap="round" />
        {isAnime ? (
          <polygon
            points="28,16 34,30 49,31 37,40 41,54 28,46 15,54 19,40 7,31 22,30"
            fill="#FBBF24"
            stroke={ink}
            strokeWidth="2.8"
            strokeLinejoin="round"
          />
        ) : (
          <g transform="rotate(-34 28 32)">
            <rect x="-2" y="16" width="58" height="32" rx="12" fill="#FF6B2C" stroke={ink} strokeWidth="3.8" />
            <rect x="20" y="16" width="12" height="32" fill="#FACC15" />
          </g>
        )}
      </g>
      <circle cx="76" cy="96" r="9" fill={skin} stroke={ink} strokeWidth={sw * 0.8} />
    </svg>
  );
}
