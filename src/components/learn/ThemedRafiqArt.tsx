"use client";

import React, { useId } from "react";
import type { RafiqCharacter, RafiqMood } from "@/lib/rafiq-companion-core";
import type { StudentThemeId } from "@/lib/student-themes";

export type NonRetroStudentTheme = Exclude<StudentThemeId, "retro">;

export interface ThemedRafiqArtProps {
  theme: NonRetroStudentTheme;
  character: RafiqCharacter;
  mood: RafiqMood;
  outfit?: string;
  className?: string;
  /** Tight square crop around the head for brand marks and circular avatars. */
  headOnly?: boolean;
  /** Extend the character seamlessly into full-body legs & shoes (school-world courtyard). */
  fullBody?: boolean;
}

/** Shared outfit color definitions across themes (football jersey stays strictly black + emerald green). */
export const OUTFIT_PALETTES = {
  "outfit-ball": {
    base: "#1B1E23",
    shade: "#111317",
    trim: "#1FA87A",
    trimLight: "#34D399",
    stripe: "#24B485",
  },
  "outfit-rocket": {
    base: "#F5F8FC",
    shade: "#D6E3F4",
    trim: "#2457A7",
    accent: "#EA580C",
    star: "#FACC15",
  },
  "outfit-palette": {
    base: "#B95826",
    shade: "#8E3E16",
    trim: "#FFF3D6",
    dots: ["#EF4444", "#FACC15", "#14B8A6", "#3B82F6"],
  },
} as const;

function normalizeMood(mood: RafiqMood | string): RafiqMood {
  if (mood === "thinking" || mood === "sad" || mood === "happy") return mood;
  return "happy";
}

/**
 * 100% original cartoon-style Rafiq (boy) & Rafiqa (girl):
 * big round head, thick clean outlines, bright flat colors, rosy cheeks,
 * bouncy curly hair tuft (boy) vs twin braided pigtails with pink bows (girl).
 */
function CartoonCharacterSvg({
  character,
  mood,
  outfit,
  className,
  headOnly,
  fullBody,
}: Omit<ThemedRafiqArtProps, "theme">) {
  const isGirl = character === "girl";
  const m = normalizeMood(mood);
  const ink = "#241C2B";
  const skin = "#F3B078";
  const skinShadow = "#E0955A";
  const hair = "#5C3118";
  const hairHighlight = "#8C512D";
  const cheek = "#FF7E93";
  const isBall = outfit === "outfit-ball";
  const isRocket = outfit === "outfit-rocket";
  const isPalette = outfit === "outfit-palette";

  const shirtBase = isBall
    ? OUTFIT_PALETTES["outfit-ball"].base
    : isRocket
      ? OUTFIT_PALETTES["outfit-rocket"].base
      : isPalette
        ? OUTFIT_PALETTES["outfit-palette"].base
        : "#2575FC";
  const shirtShade = isBall
    ? OUTFIT_PALETTES["outfit-ball"].shade
    : isRocket
      ? OUTFIT_PALETTES["outfit-rocket"].shade
      : isPalette
        ? OUTFIT_PALETTES["outfit-palette"].shade
        : "#1A56C4";

  const showFullBody = Boolean(fullBody) && !headOnly;
  const viewBox = headOnly ? "36 32 156 156" : "0 0 240 260";

  // Lower-body outfit palette (football stays black + emerald; rocket white/blue/orange)
  const bottomBase = isBall
    ? OUTFIT_PALETTES["outfit-ball"].base
    : isRocket
      ? OUTFIT_PALETTES["outfit-rocket"].base
      : isPalette
        ? "#374A67"
        : isGirl
          ? "#3B4FA3"
          : "#1E3A8A";
  const bottomShade = isBall
    ? OUTFIT_PALETTES["outfit-ball"].shade
    : isRocket
      ? OUTFIT_PALETTES["outfit-rocket"].shade
      : isPalette
        ? "#26354D"
        : isGirl
          ? "#2A397A"
          : "#172C6B";
  const shoeMain = isBall
    ? OUTFIT_PALETTES["outfit-ball"].base
    : isRocket
      ? "#EA580C"
      : isPalette
        ? "#B95826"
        : isGirl
          ? "#FF5C8D"
          : "#E5484D";
  const shoeAccent = isBall
    ? OUTFIT_PALETTES["outfit-ball"].trim
    : isRocket
      ? "#2457A7"
      : "#FFFFFF";
  const isLongPants = isRocket || (isPalette && !isGirl);
  const isSkirt = isGirl && !isBall && !isRocket;

  return (
    <svg
      viewBox={viewBox}
      className={className || "block h-full w-full overflow-visible select-none"}
      aria-hidden="true"
      focusable={false}
      data-character-art="cartoon"
      data-character-gender={character}
      data-character-mood={m}
      data-character-outfit={outfit || "default"}
      data-character-full-body={showFullBody ? "true" : undefined}
    >
      {/* Full-body relaxed left arm + animated legs & shorts/skirt (rendered behind torso hem for zero seam) */}
      {showFullBody && (
        <g data-full-body="cartoon">
          {/* Natural swinging left arm */}
          <g className="rafiq-world-arm-swing" style={{ transformOrigin: "62px 206px" }}>
            <path
              d="M62 204 Q44 232 42 264"
              stroke={ink}
              strokeWidth="26"
              strokeLinecap="round"
              fill="none"
            />
            <path
              d="M62 204 Q44 232 42 264"
              stroke={shirtBase}
              strokeWidth="18"
              strokeLinecap="round"
              fill="none"
            />
            <circle cx="41" cy="272" r="10.5" fill={skin} stroke={ink} strokeWidth="4" />
          </g>

          {/* Left leg + sneaker */}
          <g className="rafiq-world-leg-left" style={{ transformOrigin: "92px 274px" }}>
            <rect
              x="81"
              y="272"
              width="22"
              height="68"
              rx="10"
              fill={isLongPants ? bottomBase : skin}
              stroke={ink}
              strokeWidth="4.2"
            />
            {isRocket && (
              <rect x="82" y="302" width="20" height="8" rx="3" fill="#2457A7" stroke={ink} strokeWidth="2.8" />
            )}
            {!isLongPants && (
              <>
                <rect x="81" y="318" width="22" height="22" rx="4" fill="#FFFFFF" stroke={ink} strokeWidth="3.8" />
                {isBall && (
                  <rect x="83" y="323" width="18" height="5" fill={OUTFIT_PALETTES["outfit-ball"].trim} />
                )}
              </>
            )}
            {/* Left cartoon sneaker */}
            <path
              d="M76 340 C76 334 106 334 111 344 C114 350 112 358 104 358 L78 358 C73 358 72 346 76 340 Z"
              fill={shoeMain}
              stroke={ink}
              strokeWidth="4.2"
              strokeLinejoin="round"
            />
            <path d="M76 353 L110 353" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" />
            <path d="M97 343 L105 347" stroke={shoeAccent} strokeWidth="3.5" strokeLinecap="round" />
          </g>

          {/* Right leg + sneaker */}
          <g className="rafiq-world-leg-right" style={{ transformOrigin: "136px 274px" }}>
            <rect
              x="125"
              y="272"
              width="22"
              height="68"
              rx="10"
              fill={isLongPants ? bottomBase : skin}
              stroke={ink}
              strokeWidth="4.2"
            />
            {isRocket && (
              <rect x="126" y="302" width="20" height="8" rx="3" fill="#2457A7" stroke={ink} strokeWidth="2.8" />
            )}
            {!isLongPants && (
              <>
                <rect x="125" y="318" width="22" height="22" rx="4" fill="#FFFFFF" stroke={ink} strokeWidth="3.8" />
                {isBall && (
                  <rect x="127" y="323" width="18" height="5" fill={OUTFIT_PALETTES["outfit-ball"].trim} />
                )}
              </>
            )}
            {/* Right cartoon sneaker */}
            <path
              d="M120 340 C120 334 150 334 155 344 C158 350 156 358 148 358 L122 358 C117 358 116 346 120 340 Z"
              fill={shoeMain}
              stroke={ink}
              strokeWidth="4.2"
              strokeLinejoin="round"
            />
            <path d="M120 353 L154 353" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" />
            <path d="M141 343 L149 347" stroke={shoeAccent} strokeWidth="3.5" strokeLinecap="round" />
          </g>

          {/* Shorts / Skirt / Waist covering hips cleanly */}
          {isSkirt ? (
            <g>
              <path
                d="M66 250 L162 250 L174 298 Q114 307 54 298 Z"
                fill={bottomBase}
                stroke={ink}
                strokeWidth="4.4"
                strokeLinejoin="round"
              />
              <path
                d="M66 250 L84 250 L76 299 L54 298 Z"
                fill={bottomShade}
                opacity="0.55"
              />
              <path
                d="M90 258 L84 298 M114 258 L114 301 M138 258 L144 298"
                stroke={ink}
                strokeWidth="2.8"
                opacity="0.45"
                strokeLinecap="round"
              />
              <path
                d="M58 289 Q114 297 170 289"
                stroke={isPalette ? "#FFF3D6" : "#FF5C8D"}
                strokeWidth="5"
                fill="none"
                strokeLinecap="round"
              />
            </g>
          ) : (
            <g>
              <path
                d="M64 250 L164 250 L168 296 L122 296 L114 282 L106 296 L60 296 Z"
                fill={bottomBase}
                stroke={ink}
                strokeWidth="4.4"
                strokeLinejoin="round"
              />
              <path d="M65 252 L84 252 L82 294 L62 294 Z" fill={bottomShade} opacity="0.55" />
              {isBall && (
                <>
                  <path d="M68 256 L66 292" stroke={OUTFIT_PALETTES["outfit-ball"].trim} strokeWidth="5.5" strokeLinecap="round" />
                  <path d="M160 256 L162 292" stroke={OUTFIT_PALETTES["outfit-ball"].trim} strokeWidth="5.5" strokeLinecap="round" />
                </>
              )}
              {isRocket && (
                <rect x="64" y="250" width="100" height="12" rx="4" fill="#2457A7" stroke={ink} strokeWidth="3.5" />
              )}
            </g>
          )}
        </g>
      )}
      {/* Happy raised waving arm (sits cleanly behind torso & girl's right braid) */}
      {!headOnly && m === "happy" && (
        <g data-pose="happy-wave">
          <path
            d="M164 198 Q194 162 206 108"
            stroke={ink}
            strokeWidth="30"
            strokeLinecap="round"
            fill="none"
          />
          <path
            d="M164 198 Q194 162 206 108"
            stroke={shirtBase}
            strokeWidth="21"
            strokeLinecap="round"
            fill="none"
          />
          {/* Cuff accent */}
          <path
            d="M198 122 L211 126"
            stroke={isBall ? OUTFIT_PALETTES["outfit-ball"].trim : isRocket ? "#2457A7" : shirtShade}
            strokeWidth="9"
            strokeLinecap="round"
          />
          {/* Cartoon open waving hand */}
          <g transform="translate(207 90) rotate(14)" stroke={ink} strokeWidth="3.8" strokeLinejoin="round">
            <path
              d="M-12 10 C-20 4 -22 -8 -14 -10 C-9 -11 -7 -2 -6 0 L-7 -18 C-7 -24 0 -24 1 -17 L2 -4 L5 -21 C6 -27 13 -26 12 -19 L9 -3 L15 -16 C17 -22 23 -19 20 -13 L13 4 C13 13 6 20 -3 19 C-10 19 -13 14 -12 10 Z"
              fill={skin}
            />
          </g>
        </g>
      )}

      {/* Girl twin cartoon braids */}
      {isGirl && (
        <g data-hair="cartoon-girl-braids">
          {/* Left braided pigtail */}
          <g stroke={ink} strokeWidth="4" strokeLinejoin="round">
            <ellipse cx="52" cy="166" rx="14" ry="12" fill={hair} />
            <ellipse cx="47" cy="186" rx="13" ry="12" fill={hair} />
            <ellipse cx="44" cy="206" rx="12" ry="11" fill={hair} />
            <path d="M36 220 Q42 240 50 236 Q56 228 52 216 Z" fill={hair} />
            <path d="M44 216 L28 208 Q24 217 30 225 Z" fill="#FF5C8D" />
            <path d="M44 216 L60 208 Q64 217 58 225 Z" fill="#FF5C8D" />
            <circle cx="44" cy="216" r="5" fill="#E0386B" />
          </g>
          {/* Right braided pigtail (sits gently forward of shoulder) */}
          <g stroke={ink} strokeWidth="4" strokeLinejoin="round">
            <ellipse cx="176" cy="166" rx="14" ry="12" fill={hair} />
            <ellipse cx="180" cy="186" rx="13" ry="12" fill={hair} />
            <ellipse cx="182" cy="206" rx="12" ry="11" fill={hair} />
            <path d="M174 216 Q170 228 176 236 Q184 240 190 220 Z" fill={hair} />
            <path d="M182 216 L166 208 Q162 217 168 225 Z" fill="#FF5C8D" />
            <path d="M182 216 L198 208 Q202 217 196 225 Z" fill="#FF5C8D" />
            <circle cx="182" cy="216" r="5" fill="#E0386B" />
          </g>
        </g>
      )}

      {/* Torso & Outfits */}
      {!headOnly && (
        <g data-outfit={outfit || "default"}>
          {/* Main body / shoulders */}
          <path
            d={
              m === "sad"
                ? "M54 256 C54 206 72 184 114 184 C156 184 174 206 174 256 Z"
                : showFullBody
                  ? "M54 256 C54 202 72 180 114 180 C156 180 174 202 174 256 Q114 265 54 256 Z"
                  : "M50 256 C50 202 70 180 114 180 C158 180 178 202 178 256 Z"
            }
            fill={shirtBase}
            stroke={ink}
            strokeWidth="4.5"
            strokeLinejoin="round"
          />
          {/* Subtle cartoon side shading */}
          <path
            d="M54 254 C54 212 68 192 86 186 C74 204 72 232 72 254 Z"
            fill={shirtShade}
            opacity="0.65"
          />

          {/* Outfit-specific details */}
          {isBall ? (
            <g data-outfit-colors="black-green">
              {/* Twin emerald-green vertical football stripes starting cleanly from shoulder */}
              <path d="M84 189 L80 254" stroke={OUTFIT_PALETTES["outfit-ball"].stripe} strokeWidth="7.5" strokeLinecap="round" />
              <path d="M94 189 L91 254" stroke={OUTFIT_PALETTES["outfit-ball"].trimLight} strokeWidth="3.5" strokeLinecap="round" />
              <path d="M144 189 L148 254" stroke={OUTFIT_PALETTES["outfit-ball"].stripe} strokeWidth="7.5" strokeLinecap="round" />
              <path d="M134 189 L137 254" stroke={OUTFIT_PALETTES["outfit-ball"].trimLight} strokeWidth="3.5" strokeLinecap="round" />
              {/* Crisp emerald-green athletic crew collar */}
              <path
                d="M91 182 Q114 202 137 182 Q132 192 114 195 Q96 192 91 182 Z"
                fill={OUTFIT_PALETTES["outfit-ball"].trim}
                stroke={ink}
                strokeWidth="3.5"
                strokeLinejoin="round"
              />
              <path
                d="M92 183 Q114 201 136 183"
                fill="none"
                stroke={OUTFIT_PALETTES["outfit-ball"].trim}
                strokeWidth="8"
                strokeLinecap="round"
              />
              <path
                d="M90 183 Q114 204 138 183"
                fill="none"
                stroke={ink}
                strokeWidth="3.2"
                strokeLinecap="round"
              />
            </g>
          ) : isRocket ? (
            <g>
              <rect x="86" y="177" width="56" height="14" rx="7" fill="#EA580C" stroke={ink} strokeWidth="3.8" />
              <path d="M72 198 Q114 210 156 198" stroke="#2457A7" strokeWidth="6" fill="none" strokeLinecap="round" />
              {m !== "sad" && (
                <polygon
                  points="114,210 119,221 131,222 122,230 125,242 114,235 103,242 106,230 97,222 109,221"
                  fill="#FACC15"
                  stroke={ink}
                  strokeWidth="3"
                  strokeLinejoin="round"
                />
              )}
            </g>
          ) : isPalette ? (
            <g>
              <path d="M88 182 Q114 202 140 182" fill="#FFF3D6" stroke={ink} strokeWidth="3.8" />
              {m !== "sad" && (
                <>
                  <circle cx="96" cy="224" r="6" fill="#EF4444" stroke={ink} strokeWidth="2.5" />
                  <circle cx="114" cy="218" r="6" fill="#FACC15" stroke={ink} strokeWidth="2.5" />
                  <circle cx="132" cy="224" r="6" fill="#14B8A6" stroke={ink} strokeWidth="2.5" />
                  <circle cx="114" cy="236" r="5.5" fill="#3B82F6" stroke={ink} strokeWidth="2.5" />
                </>
              )}
            </g>
          ) : (
            <g>
              {/* Default cartoon hoodie collar + big cheerful gold star */}
              <path
                d="M78 184 Q114 206 150 184 Q142 174 114 176 Q86 174 78 184 Z"
                fill={shirtShade}
                stroke={ink}
                strokeWidth="3.8"
                strokeLinejoin="round"
              />
              <path d="M102 195 L100 210 M126 195 L128 210" stroke="#FFFDF9" strokeWidth="3.5" strokeLinecap="round" />
              {m !== "sad" && (
                <polygon
                  points="114,209 120,221 133,223 123,232 126,245 114,238 102,245 105,232 95,223 108,221"
                  fill="#FFD43B"
                  stroke={ink}
                  strokeWidth="3.2"
                  strokeLinejoin="round"
                />
              )}
            </g>
          )}

          {/* Sad folded arms cleanly across chest */}
          {m === "sad" && (
            <g data-pose="sad-arms" stroke={ink} strokeWidth="4" strokeLinejoin="round">
              <rect x="64" y="218" width="100" height="22" rx="11" fill={shirtBase} />
              <path d="M84 229 Q114 224 144 229" stroke={ink} strokeWidth="3.4" fill="none" strokeLinecap="round" />
              <ellipse cx="76" cy="228" rx="10" ry="8" fill={skin} />
              <ellipse cx="152" cy="228" rx="10" ry="8" fill={skin} />
            </g>
          )}
        </g>
      )}

      {/* Neck */}
      <rect x="102" y="162" width="24" height="26" rx="10" fill={skinShadow} stroke={ink} strokeWidth="4" />

      {/* Cartoon Ears */}
      <g stroke={ink} strokeWidth="4.2">
        <circle cx="56" cy="118" r="14" fill={skin} />
        <path d="M52 114 Q57 118 53 123" stroke={skinShadow} strokeWidth="3.5" fill="none" strokeLinecap="round" />
        <circle cx="172" cy="118" r="14" fill={skin} />
        <path d="M176 114 Q171 118 175 123" stroke={skinShadow} strokeWidth="3.5" fill="none" strokeLinecap="round" />
      </g>

      {/* Big Round Cartoon Head */}
      <ellipse
        cx="114"
        cy="115"
        rx="58"
        ry="54"
        fill={skin}
        stroke={ink}
        strokeWidth="4.5"
      />
      <path d="M74 146 Q114 166 154 146" stroke={skinShadow} strokeWidth="4" fill="none" opacity="0.45" strokeLinecap="round" />

      {/* Rosy Cartoon Cheeks & Freckles */}
      <ellipse cx="77" cy="130" rx="11" ry="7" fill={cheek} opacity={m === "sad" ? 0.35 : 0.68} />
      <ellipse cx="151" cy="130" rx="11" ry="7" fill={cheek} opacity={m === "sad" ? 0.35 : 0.68} />
      <g fill="#B66334" opacity="0.65">
        <circle cx="84" cy="127" r="1.8" />
        <circle cx="91" cy="130" r="1.6" />
        <circle cx="137" cy="130" r="1.6" />
        <circle cx="144" cy="127" r="1.8" />
      </g>

      {/* Cute cartoon button nose */}
      <path d="M110 124 Q114 129 118 124" stroke="#B66334" strokeWidth="3.4" fill="none" strokeLinecap="round" />

      {/* Expressions: Eyebrows + Eyes + Mouth */}
      {m === "happy" && (
        <g data-expression="happy">
          <path d="M78 88 Q92 78 104 86" stroke={ink} strokeWidth="4.6" fill="none" strokeLinecap="round" />
          <path d="M124 86 Q136 78 150 88" stroke={ink} strokeWidth="4.6" fill="none" strokeLinecap="round" />
          <g>
            <ellipse cx="92" cy="110" rx="13.5" ry="15" fill="#FFFFFF" stroke={ink} strokeWidth="4" />
            <ellipse cx="136" cy="110" rx="13.5" ry="15" fill="#FFFFFF" stroke={ink} strokeWidth="4" />
            <circle cx="94" cy="111" r="7.5" fill={ink} />
            <circle cx="138" cy="111" r="7.5" fill={ink} />
            <circle cx="91" cy="106" r="3.4" fill="#FFFFFF" />
            <circle cx="135" cy="106" r="3.4" fill="#FFFFFF" />
            <circle cx="97" cy="115" r="1.6" fill="#FFFFFF" />
            <circle cx="141" cy="115" r="1.6" fill="#FFFFFF" />
            <path d="M78 122 Q92 117 105 123" stroke={skin} strokeWidth="5" fill="none" strokeLinecap="round" />
            <path d="M123 123 Q136 117 150 122" stroke={skin} strokeWidth="5" fill="none" strokeLinecap="round" />
            {isGirl && (
              <g stroke={ink} strokeWidth="3.4" strokeLinecap="round">
                <path d="M78 102 L72 96 M81 96 L76 90" />
                <path d="M150 102 L156 96 M147 96 L152 90" />
              </g>
            )}
          </g>
          <path
            d="M92 137 Q114 142 136 137 C135 156 125 161 114 161 C103 161 93 156 92 137 Z"
            fill="#6E1E2B"
            stroke={ink}
            strokeWidth="3.8"
            strokeLinejoin="round"
          />
          <path d="M97 139 Q114 143 131 139 L129 145 Q114 148 99 145 Z" fill="#FFFFFF" />
          <ellipse cx="114" cy="155" rx="11" ry="5" fill="#FF6B8B" />
        </g>
      )}

      {m === "thinking" && (
        <g data-expression="thinking">
          <path d="M78 90 Q91 84 104 90" stroke={ink} strokeWidth="4.6" fill="none" strokeLinecap="round" />
          <path d="M124 82 Q137 74 150 84" stroke={ink} strokeWidth="4.6" fill="none" strokeLinecap="round" />
          <g>
            <ellipse cx="92" cy="110" rx="13.5" ry="14.5" fill="#FFFFFF" stroke={ink} strokeWidth="4" />
            <ellipse cx="136" cy="110" rx="13.5" ry="14.5" fill="#FFFFFF" stroke={ink} strokeWidth="4" />
            <circle cx="97" cy="105" r="7" fill={ink} />
            <circle cx="141" cy="105" r="7" fill={ink} />
            <circle cx="94" cy="101" r="3" fill="#FFFFFF" />
            <circle cx="138" cy="101" r="3" fill="#FFFFFF" />
            {isGirl && (
              <g stroke={ink} strokeWidth="3.4" strokeLinecap="round">
                <path d="M78 102 L72 96 M81 96 L76 90" />
                <path d="M150 102 L156 96 M147 96 L152 90" />
              </g>
            )}
          </g>
          <path d="M103 144 Q115 148 128 141" stroke={ink} strokeWidth="4" fill="none" strokeLinecap="round" />
          {/* Clean double-stroked cartoon sleeve + hand-to-chin */}
          {!headOnly && (
            <g data-pose="thinking-hand">
              <path d="M73 220 Q82 190 92 172" stroke={ink} strokeWidth="25" strokeLinecap="round" fill="none" />
              <path d="M73 220 Q82 190 92 172" stroke={shirtBase} strokeWidth="17" strokeLinecap="round" fill="none" />
              <path
                d="M84 166 C82 154 90 144 95 146 C99 148 97 160 97 163 L106 164 C112 165 112 173 105 174 L102 182 C98 187 86 186 84 176 Z"
                fill={skin}
                stroke={ink}
                strokeWidth="3.8"
                strokeLinejoin="round"
              />
            </g>
          )}
          {!headOnly && (
            <g data-prop="thought-bubble">
              <circle cx="176" cy="70" r="5" fill="#FFFFFF" stroke={ink} strokeWidth="3" />
              <circle cx="187" cy="58" r="7" fill="#FFFFFF" stroke={ink} strokeWidth="3" />
              <path
                d="M192 48 C184 48 182 36 190 32 C192 22 206 20 212 27 C222 24 232 34 226 44 C232 52 222 60 212 56 C206 60 194 56 192 48 Z"
                fill="#FFFFFF"
                stroke={ink}
                strokeWidth="3.4"
                strokeLinejoin="round"
              />
              <text
                x="208"
                y="47"
                textAnchor="middle"
                fontSize="20"
                fontWeight="900"
                fill="#D94A08"
                fontFamily="system-ui, sans-serif"
              >
                ؟
              </text>
            </g>
          )}
        </g>
      )}

      {m === "sad" && (
        <g data-expression="sad">
          <path d="M77 95 Q91 93 103 84" stroke={ink} strokeWidth="4.6" fill="none" strokeLinecap="round" />
          <path d="M125 84 Q137 93 151 95" stroke={ink} strokeWidth="4.6" fill="none" strokeLinecap="round" />
          <g>
            <ellipse cx="92" cy="113" rx="13" ry="13.5" fill="#FFFFFF" stroke={ink} strokeWidth="4" />
            <ellipse cx="136" cy="113" rx="13" ry="13.5" fill="#FFFFFF" stroke={ink} strokeWidth="4" />
            <circle cx="93" cy="117" r="6.5" fill={ink} />
            <circle cx="135" cy="117" r="6.5" fill={ink} />
            <circle cx="90" cy="113" r="2.6" fill="#FFFFFF" />
            <circle cx="132" cy="113" r="2.6" fill="#FFFFFF" />
            <path d="M78 109 Q92 103 106 108 L105 99 Q92 94 79 99 Z" fill={skin} stroke={ink} strokeWidth="3.5" strokeLinejoin="round" />
            <path d="M122 108 Q136 103 150 109 L149 99 Q136 94 123 99 Z" fill={skin} stroke={ink} strokeWidth="3.5" strokeLinejoin="round" />
            {isGirl && (
              <g stroke={ink} strokeWidth="3.2" strokeLinecap="round">
                <path d="M78 112 L72 114" />
                <path d="M150 112 L156 114" />
              </g>
            )}
          </g>
          <path
            d="M148 122 C154 130 156 136 150 139 C144 141 141 135 145 129 Z"
            fill="#56CCF2"
            stroke="#1D5FD6"
            strokeWidth="2.5"
          />
          <circle cx="148" cy="133" r="1.8" fill="#FFFFFF" />
          <path d="M98 152 Q114 138 130 152" stroke={ink} strokeWidth="4.2" fill="none" strokeLinecap="round" />
        </g>
      )}

      {/* Hair front layer — distinct boy curly tuft vs girl parted bangs */}
      {isGirl ? (
        <g data-hair="cartoon-girl-front">
          <path
            d="M55 110 C52 64 80 48 114 48 C148 48 176 64 173 110 C166 86 146 74 114 64 C82 74 62 86 55 110 Z"
            fill={hair}
            stroke={ink}
            strokeWidth="4.5"
            strokeLinejoin="round"
          />
          <path d="M74 66 Q92 56 106 62" stroke={hairHighlight} strokeWidth="6" fill="none" strokeLinecap="round" />
          <path d="M124 62 Q140 56 154 66" stroke={hairHighlight} strokeWidth="6" fill="none" strokeLinecap="round" />
        </g>
      ) : (
        <g data-hair="cartoon-boy-curly">
          <path
            d="M56 108 C50 86 60 66 76 60 C72 44 92 34 106 44 C114 28 138 30 142 46 C158 42 172 56 164 72 C176 80 176 98 168 110 C162 92 148 80 134 80 C124 72 104 72 94 82 C78 80 64 90 56 108 Z"
            fill={hair}
            stroke={ink}
            strokeWidth="4.5"
            strokeLinejoin="round"
          />
          <path d="M84 56 Q96 46 108 54" stroke={hairHighlight} strokeWidth="5.5" fill="none" strokeLinecap="round" />
          <path d="M122 48 Q134 42 142 52" stroke={hairHighlight} strokeWidth="5.5" fill="none" strokeLinecap="round" />
        </g>
      )}
    </svg>
  );
}

/**
 * 100% original anime-style Rafiq (boy) & Rafiqa (girl):
 * sculpted jawline, crisp dark-indigo lineart, 2-tone cel shading,
 * large expressive layered-iris eyes with dual catchlights,
 * dynamic spiky layered boy hair / sleek bangs + twin braids girl hair,
 * original school-style outfits (and full store outfits), sparkle accents.
 */
function AnimeCharacterSvg({
  character,
  mood,
  outfit,
  className,
  headOnly,
  fullBody,
}: Omit<ThemedRafiqArtProps, "theme">) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const isGirl = character === "girl";
  const m = normalizeMood(mood);
  const irisGradId = `anime-iris-${character}-${m}-${outfit || "def"}-${uid}`;
  const ink = "#261E42";
  const skin = "#F7C39B";
  const skinShadow = "#E5A073";
  const hairBase = isGirl ? "#5B3228" : "#3E2620";
  const hairDark = isGirl ? "#3E1F1A" : "#261513";
  const hairSheen = isGirl ? "#A46B5A" : "#805548";
  const isBall = outfit === "outfit-ball";
  const isRocket = outfit === "outfit-rocket";
  const isPalette = outfit === "outfit-palette";

  // Distinct jewel-toned anime eyes: warm amber-topaz for Rafiq, luminous amethyst-rose for Rafiqa
  const irisTop = isGirl ? "#4A206E" : "#3A2216";
  const irisMid = isGirl ? "#8E44AD" : "#8F5024";
  const irisGlow = isGirl ? "#F7A8D8" : "#F6C270";

  const jacketBase = isBall
    ? OUTFIT_PALETTES["outfit-ball"].base
    : isRocket
      ? OUTFIT_PALETTES["outfit-rocket"].base
      : isPalette
        ? OUTFIT_PALETTES["outfit-palette"].base
        : isGirl
          ? "#3B3478"
          : "#2C356B";
  const jacketShadow = isBall
    ? OUTFIT_PALETTES["outfit-ball"].shade
    : isRocket
      ? OUTFIT_PALETTES["outfit-rocket"].shade
      : isPalette
        ? OUTFIT_PALETTES["outfit-palette"].shade
        : isGirl
          ? "#292359"
          : "#1D244D";

  const showFullBody = Boolean(fullBody) && !headOnly;
  const viewBox = headOnly ? "38 34 152 152" : "0 0 240 260";

  const bottomBase = isBall
    ? OUTFIT_PALETTES["outfit-ball"].base
    : isRocket
      ? OUTFIT_PALETTES["outfit-rocket"].base
      : isPalette
        ? "#3B3459"
        : isGirl
          ? "#4C3D8F"
          : "#334155";
  const bottomShadow = isBall
    ? OUTFIT_PALETTES["outfit-ball"].shade
    : isRocket
      ? OUTFIT_PALETTES["outfit-rocket"].shade
      : isPalette
        ? "#292342"
        : isGirl
          ? "#34286B"
          : "#1E293B";
  const shoeMain = isBall
    ? OUTFIT_PALETTES["outfit-ball"].base
    : isRocket
      ? "#EA580C"
      : "#261E42";
  const shoeAccent = isBall
    ? OUTFIT_PALETTES["outfit-ball"].trim
    : isRocket
      ? "#38BDF8"
      : isGirl
        ? "#F472B6"
        : "#F8FAFC";
  const isLongPants = !isBall && (!isGirl || isRocket);
  const isSkirt = isGirl && !isBall && !isRocket;

  return (
    <svg
      viewBox={viewBox}
      className={className || "block h-full w-full overflow-visible select-none"}
      aria-hidden="true"
      focusable={false}
      data-character-art="anime"
      data-character-gender={character}
      data-character-mood={m}
      data-character-outfit={outfit || "default"}
      data-character-full-body={showFullBody ? "true" : undefined}
    >
      <defs>
        <linearGradient id={irisGradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={irisTop} />
          <stop offset="56%" stopColor={irisMid} />
          <stop offset="100%" stopColor={irisGlow} />
        </linearGradient>
      </defs>

      {/* Crisp anime 4-point sparkle accents (clear of hands & hair) */}
      {!headOnly && (
        <g data-accent="anime-sparkles">
          <path
            d="M32 62 L35 70 L43 73 L35 76 L32 84 L29 76 L21 73 L29 70 Z"
            fill={m === "sad" ? "#93C5FD" : "#FBBF24"}
            opacity={m === "sad" ? 0.55 : 0.92}
          />
          {m === "happy" && (
            <>
              <path
                d="M192 34 L195 42 L203 45 L195 48 L192 56 L189 48 L181 45 L189 42 Z"
                fill="#F472B6"
              />
              <path
                d="M225 58 L227 63 L232 65 L227 67 L225 72 L223 67 L218 65 L223 63 Z"
                fill="#38BDF8"
              />
            </>
          )}
        </g>
      )}

      {/* Back hair volume */}
      {isGirl ? (
        <g data-hair="anime-girl-back" stroke={ink} strokeWidth="2.4" strokeLinejoin="round">
          <path d="M58 106 C54 58 82 38 114 38 C146 38 174 58 170 106 L166 154 L62 154 Z" fill={hairDark} />
        </g>
      ) : (
        <g data-hair="anime-boy-back" stroke={ink} strokeWidth="2.4" strokeLinejoin="round">
          <path
            d="M52 114 L44 92 L58 82 L52 60 L74 54 L84 36 L104 44 L124 30 L140 46 L160 40 L164 60 L180 68 L170 90 L180 106 L166 118 Z"
            fill={hairDark}
          />
        </g>
      )}

      {/* Happy raised waving arm (anime sleek silhouette) */}
      {!headOnly && m === "happy" && (
        <g data-pose="happy-wave">
          <path
            d="M160 198 Q188 164 200 112"
            stroke={ink}
            strokeWidth="22"
            strokeLinecap="round"
            fill="none"
          />
          <path
            d="M160 198 Q188 164 200 112"
            stroke={jacketBase}
            strokeWidth="17"
            strokeLinecap="round"
            fill="none"
          />
          <path
            d="M192 124 L206 128"
            stroke={isBall ? OUTFIT_PALETTES["outfit-ball"].trim : "#FFFFFF"}
            strokeWidth="6"
            strokeLinecap="round"
          />
          <g transform="translate(202 95) rotate(14)" stroke={ink} strokeWidth="2.2" strokeLinejoin="round">
            <path
              d="M-9 10 C-16 4 -18 -5 -12 -7 C-8 -8 -6 -1 -5 1 L-5 -16 C-5 -21 0 -21 1 -15 L2 -3 L5 -19 C6 -24 11 -23 10 -17 L8 -2 L13 -14 C15 -19 19 -17 17 -11 L11 4 C11 12 5 17 -2 17 C-7 17 -10 13 -9 10 Z"
              fill={skin}
            />
          </g>
        </g>
      )}

      {/* Full-body anime left arm + cel-shaded trousers/skirt + legs + shoes */}
      {showFullBody && (
        <g data-full-body="anime">
          {/* Sleek swinging left arm */}
          <g className="rafiq-world-arm-swing" style={{ transformOrigin: "66px 206px" }}>
            <path
              d="M66 204 Q50 234 46 264"
              stroke={ink}
              strokeWidth="20"
              strokeLinecap="round"
              fill="none"
            />
            <path
              d="M66 204 Q50 234 46 264"
              stroke={jacketBase}
              strokeWidth="15.5"
              strokeLinecap="round"
              fill="none"
            />
            <path
              d="M42 254 L53 256"
              stroke={isBall ? OUTFIT_PALETTES["outfit-ball"].trim : "#FFFFFF"}
              strokeWidth="5"
              strokeLinecap="round"
            />
            <ellipse cx="45" cy="271" rx="8.5" ry="9" fill={skin} stroke={ink} strokeWidth="2.4" />
          </g>

          {/* Left leg + shoe */}
          <g className="rafiq-world-leg-left" style={{ transformOrigin: "94px 274px" }}>
            <rect
              x="85"
              y="272"
              width="19"
              height="68"
              rx="8"
              fill={isLongPants ? bottomBase : skin}
              stroke={ink}
              strokeWidth="2.6"
            />
            {isLongPants && (
              <rect x="96" y="274" width="6.5" height="64" rx="3" fill={bottomShadow} opacity="0.6" />
            )}
            {isRocket && (
              <rect x="86" y="304" width="17" height="7" rx="2.5" fill="#2457A7" stroke={ink} strokeWidth="1.8" />
            )}
            {!isLongPants && (
              <>
                <rect x="85" y="314" width="19" height="26" rx="3" fill="#FFFFFF" stroke={ink} strokeWidth="2.4" />
                {isBall ? (
                  <rect x="86.5" y="319" width="16" height="4.5" fill={OUTFIT_PALETTES["outfit-ball"].trim} />
                ) : (
                  <rect x="86.5" y="318" width="16" height="3" fill="#EC4899" opacity="0.7" />
                )}
              </>
            )}
            <path
              d="M81 341 C81 336 106 336 111 345 C113 350 112 357 104 357 L83 357 C78 357 78 346 81 341 Z"
              fill={shoeMain}
              stroke={ink}
              strokeWidth="2.6"
              strokeLinejoin="round"
            />
            <path d="M81 353 L109 353" stroke="#FFFFFF" strokeWidth="2.6" strokeLinecap="round" />
            <path d="M97 344 L105 347" stroke={shoeAccent} strokeWidth="2.4" strokeLinecap="round" />
          </g>

          {/* Right leg + shoe */}
          <g className="rafiq-world-leg-right" style={{ transformOrigin: "134px 274px" }}>
            <rect
              x="124"
              y="272"
              width="19"
              height="68"
              rx="8"
              fill={isLongPants ? bottomBase : skin}
              stroke={ink}
              strokeWidth="2.6"
            />
            {isLongPants && (
              <rect x="135" y="274" width="6.5" height="64" rx="3" fill={bottomShadow} opacity="0.6" />
            )}
            {isRocket && (
              <rect x="125" y="304" width="17" height="7" rx="2.5" fill="#2457A7" stroke={ink} strokeWidth="1.8" />
            )}
            {!isLongPants && (
              <>
                <rect x="124" y="314" width="19" height="26" rx="3" fill="#FFFFFF" stroke={ink} strokeWidth="2.4" />
                {isBall ? (
                  <rect x="125.5" y="319" width="16" height="4.5" fill={OUTFIT_PALETTES["outfit-ball"].trim} />
                ) : (
                  <rect x="125.5" y="318" width="16" height="3" fill="#EC4899" opacity="0.7" />
                )}
              </>
            )}
            <path
              d="M120 341 C120 336 145 336 150 345 C152 350 151 357 143 357 L122 357 C117 357 117 346 120 341 Z"
              fill={shoeMain}
              stroke={ink}
              strokeWidth="2.6"
              strokeLinejoin="round"
            />
            <path d="M120 353 L148 353" stroke="#FFFFFF" strokeWidth="2.6" strokeLinecap="round" />
            <path d="M136 344 L144 347" stroke={shoeAccent} strokeWidth="2.4" strokeLinecap="round" />
          </g>

          {/* Pleated anime school skirt or tailored trousers/shorts */}
          {isSkirt ? (
            <g>
              <path
                d="M70 250 L158 250 L170 299 Q114 307 58 299 Z"
                fill={bottomBase}
                stroke={ink}
                strokeWidth="2.6"
                strokeLinejoin="round"
              />
              <path d="M136 251 L158 251 L169 298 L142 301 Z" fill={bottomShadow} opacity="0.6" />
              <path
                d="M84 256 L77 298 M102 256 L99 300 M126 256 L129 300 M144 256 L151 298"
                stroke={ink}
                strokeWidth="2"
                opacity="0.55"
                strokeLinecap="round"
              />
              <path
                d="M61 291 Q114 298 167 291"
                stroke={isPalette ? "#FFFDF9" : "#EC4899"}
                strokeWidth="4"
                fill="none"
                strokeLinecap="round"
              />
            </g>
          ) : (
            <g>
              <path
                d="M68 250 L160 250 L163 294 L120 294 L114 282 L108 294 L65 294 Z"
                fill={bottomBase}
                stroke={ink}
                strokeWidth="2.6"
                strokeLinejoin="round"
              />
              <path d="M138 251 L159 251 L161 293 L140 293 Z" fill={bottomShadow} opacity="0.6" />
              {isBall && (
                <>
                  <path d="M72 256 L70 291" stroke={OUTFIT_PALETTES["outfit-ball"].trim} strokeWidth="5" strokeLinecap="round" />
                  <path d="M156 256 L158 291" stroke={OUTFIT_PALETTES["outfit-ball"].trim} strokeWidth="5" strokeLinecap="round" />
                </>
              )}
              {isRocket && (
                <rect x="68" y="250" width="92" height="10" rx="3" fill="#2457A7" stroke={ink} strokeWidth="2.2" />
              )}
            </g>
          )}
        </g>
      )}

      {/* Anime Torso & Original School / Store Outfits (2-tone cel shaded) */}
      {!headOnly && (
        <g data-outfit={outfit || "default"}>
          <path
            d={
              m === "sad"
                ? "M60 256 C62 208 78 186 114 186 C150 186 166 208 168 256 Z"
                : showFullBody
                  ? "M58 256 C60 204 78 182 114 182 C150 182 168 204 170 256 Q114 263 58 256 Z"
                  : "M56 256 C58 204 76 182 114 182 C152 182 170 204 172 256 Z"
            }
            fill={jacketBase}
            stroke={ink}
            strokeWidth="2.6"
            strokeLinejoin="round"
          />
          {/* Crisp 2-tone cel shadow on right shoulder/side */}
          <path
            d="M142 188 C158 196 168 214 170 255 L146 255 C146 226 144 202 142 188 Z"
            fill={jacketShadow}
          />

          {isBall ? (
            <g data-outfit-colors="black-green">
              {/* Twin emerald-green vertical stripes starting cleanly from shoulder */}
              <path d="M84 188 L80 255" stroke={OUTFIT_PALETTES["outfit-ball"].stripe} strokeWidth="7.5" />
              <path d="M94 188 L91 255" stroke={OUTFIT_PALETTES["outfit-ball"].trimLight} strokeWidth="3.5" />
              <path d="M144 188 L148 255" stroke={OUTFIT_PALETTES["outfit-ball"].stripe} strokeWidth="7.5" />
              <path d="M134 188 L137 255" stroke={OUTFIT_PALETTES["outfit-ball"].trimLight} strokeWidth="3.5" />
              {/* Sleek emerald-green athletic V-collar */}
              <path
                d="M93 182 L114 203 L135 182"
                fill="none"
                stroke={OUTFIT_PALETTES["outfit-ball"].trim}
                strokeWidth="7.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path d="M93 182 L114 203 L135 182" fill="none" stroke={ink} strokeWidth="2.2" strokeLinejoin="round" />
            </g>
          ) : isRocket ? (
            <g>
              <path d="M88 182 Q114 198 140 182 L136 196 Q114 208 92 196 Z" fill="#2457A7" stroke={ink} strokeWidth="2.2" />
              <path d="M68 206 L160 206" stroke="#38BDF8" strokeWidth="4" />
              {m !== "sad" && (
                <polygon
                  points="114,214 118,223 128,224 121,231 123,241 114,235 105,241 107,231 100,224 110,223"
                  fill="#FACC15"
                  stroke={ink}
                  strokeWidth="2"
                />
              )}
            </g>
          ) : isPalette ? (
            <g>
              <path d="M92 182 L114 206 L136 182 Z" fill="#FFFDF9" stroke={ink} strokeWidth="2.2" />
              {m !== "sad" && (
                <>
                  <circle cx="98" cy="226" r="5" fill="#EF4444" stroke={ink} strokeWidth="1.8" />
                  <circle cx="114" cy="220" r="5" fill="#FACC15" stroke={ink} strokeWidth="1.8" />
                  <circle cx="130" cy="226" r="5" fill="#14B8A6" stroke={ink} strokeWidth="1.8" />
                </>
              )}
            </g>
          ) : isGirl ? (
            /* Original anime school cardigan/blazer + white Peter-Pan collar + sakura ribbon */
            <g data-outfit-style="anime-school-girl">
              <path
                d="M94 182 Q82 196 98 204 L114 194 L130 204 Q146 196 134 182 Z"
                fill="#FFFFFF"
                stroke={ink}
                strokeWidth="2.2"
                strokeLinejoin="round"
              />
              {m !== "sad" && (
                <path d="M98 204 L106 255 M130 204 L122 255" stroke="#EDE9FE" strokeWidth="2.2" opacity="0.65" />
              )}
              <path d="M114 198 L98 192 L100 206 Z M114 198 L130 192 L128 206 Z" fill="#EC4899" stroke={ink} strokeWidth="2" strokeLinejoin="round" />
              <path d="M110 202 L104 221 L113 216 Z M118 202 L124 221 L115 216 Z" fill="#DB2777" stroke={ink} strokeWidth="1.8" strokeLinejoin="round" />
              <circle cx="114" cy="199" r="4.5" fill="#F472B6" stroke={ink} strokeWidth="2" />
              {m !== "sad" && (
                <polygon points="140,214 142.5,219 148,219.5 144,223 145,228.5 140,225.5 135,228.5 136,223 132,219.5 137.5,219" fill="#FBBF24" stroke={ink} strokeWidth="1.4" />
              )}
            </g>
          ) : (
            /* Original anime school blazer + white collared shirt + teal/gold tie */
            <g data-outfit-style="anime-school-boy">
              <path d="M94 182 L114 218 L134 182 Z" fill="#FFFFFF" stroke={ink} strokeWidth="2.2" strokeLinejoin="round" />
              <path d="M94 182 L106 196 L114 188 L122 196 L134 182" fill="#F5F3FF" stroke={ink} strokeWidth="2" strokeLinejoin="round" />
              <polygon points="110,192 118,192 120,226 114,234 108,226" fill="#0D9488" stroke={ink} strokeWidth="2" strokeLinejoin="round" />
              <path d="M109 206 L119 211 M109 217 L119 222" stroke="#FBBF24" strokeWidth="2.6" />
              <path d="M94 182 L82 204 L98 214 L114 226" fill="none" stroke={ink} strokeWidth="2.2" strokeLinejoin="round" />
              <path d="M134 182 L146 204 L130 214 L114 226" fill="none" stroke={ink} strokeWidth="2.2" strokeLinejoin="round" />
              {m !== "sad" && (
                <polygon points="141,214 143.5,219 149,219.5 145,223 146,228.5 141,225.5 136,228.5 137,223 133,219.5 138.5,219" fill="#FBBF24" stroke={ink} strokeWidth="1.4" />
              )}
            </g>
          )}

          {/* Sad tucked arms */}
          {m === "sad" && (
            <g data-pose="sad-arms" stroke={ink} strokeWidth="2.5" strokeLinejoin="round">
              <rect x="68" y="220" width="92" height="20" rx="10" fill={jacketBase} />
              <path d="M88 230 Q114 226 140 230" stroke={ink} strokeWidth="2" fill="none" strokeLinecap="round" />
              <ellipse cx="78" cy="230" rx="8.5" ry="6.5" fill={skin} />
              <ellipse cx="150" cy="230" rx="8.5" ry="6.5" fill={skin} />
            </g>
          )}
        </g>
      )}

      {/* Slender anime neck + crisp 2-tone cel shadow */}
      <rect x="104" y="162" width="20" height="24" rx="8" fill={skin} stroke={ink} strokeWidth="2.4" />
      <path d="M105 166 Q114 178 123 166 L123 176 Q114 182 105 176 Z" fill={skinShadow} />

      {/* Delicate anime ears */}
      <g stroke={ink} strokeWidth="2.3">
        <ellipse cx="62" cy="118" rx="8.5" ry="12" fill={skin} />
        <path d="M60 114 Q64 118 61 123" stroke={skinShadow} strokeWidth="2" fill="none" />
        <ellipse cx="166" cy="118" rx="8.5" ry="12" fill={skin} />
        <path d="M168 114 Q164 118 167 123" stroke={skinShadow} strokeWidth="2" fill="none" />
      </g>

      {/* Sculpted anime face silhouette + cel cheek shadow */}
      <path
        d="M64 102 C64 62 164 62 164 102 C164 142 138 166 114 169 C90 166 64 142 64 102 Z"
        fill={skin}
        stroke={ink}
        strokeWidth="2.6"
        strokeLinejoin="round"
      />
      <path
        d="M150 98 C154 132 134 156 114 166 C137 163 162 140 162 102 Z"
        fill={skinShadow}
        opacity="0.55"
      />

      {/* Soft anime blush + diagonal hatch marks */}
      <g opacity={m === "sad" ? 0.35 : 0.72}>
        <ellipse cx="81" cy="133" rx="10" ry="5.5" fill="#FF8FAB" />
        <ellipse cx="147" cy="133" rx="10" ry="5.5" fill="#FF8FAB" />
        <g stroke="#E15B82" strokeWidth="1.4" strokeLinecap="round" opacity="0.7">
          <path d="M76 135 L79 130 M81 135 L84 130 M86 135 L89 130" />
          <path d="M141 135 L144 130 M146 135 L149 130 M151 135 L154 130" />
        </g>
      </g>

      {/* Subtle anime nose shadow */}
      <path d="M113 127 L115 131" stroke="#B86B43" strokeWidth="2" strokeLinecap="round" />

      {/* Large Expressive Anime Eyes + Eyebrows + Mouth */}
      {m === "happy" && (
        <g data-expression="happy">
          <path d="M78 88 Q91 81 104 86" stroke={ink} strokeWidth="2.8" fill="none" strokeLinecap="round" />
          <path d="M124 86 Q137 81 150 88" stroke={ink} strokeWidth="2.8" fill="none" strokeLinecap="round" />
          {[91, 137].map((cx, idx) => (
            <g key={cx}>
              <ellipse cx={cx} cy="113" rx="13.5" ry="15.5" fill="#FFFFFF" />
              <ellipse cx={cx} cy="114" rx="10.5" ry="13.5" fill={`url(#${irisGradId})`} />
              <ellipse cx={cx} cy="113" rx="5" ry="6.5" fill="#1A1026" />
              <path d={`M${cx - 6} 122 Q${cx} 126 ${cx + 6} 122`} stroke={irisGlow} strokeWidth="2.6" fill="none" strokeLinecap="round" />
              <circle cx={cx - 4.5} cy="107" r="4" fill="#FFFFFF" />
              <circle cx={cx + 4.5} cy="119" r="2" fill="#FFFFFF" />
              <path
                d={
                  idx === 0
                    ? `M${cx - 15} 107 Q${cx} 94 ${cx + 14} 105`
                    : `M${cx - 14} 105 Q${cx} 94 ${cx + 15} 107`
                }
                stroke={ink}
                strokeWidth={isGirl ? "4.6" : "4"}
                fill="none"
                strokeLinecap="round"
              />
              {isGirl && (
                <path
                  d={idx === 0 ? `M${cx - 14} 106 L${cx - 19} 101` : `M${cx + 14} 106 L${cx + 19} 101`}
                  stroke={ink}
                  strokeWidth="2.6"
                  strokeLinecap="round"
                />
              )}
              <path d={`M${cx - 9} 127 Q${cx} 130 ${cx + 9} 127`} stroke={ink} strokeWidth="1.6" fill="none" strokeLinecap="round" opacity="0.65" />
            </g>
          ))}
          <path
            d="M99 141 Q114 145 129 141 C128 156 121 160 114 160 C107 160 100 156 99 141 Z"
            fill="#8F2843"
            stroke={ink}
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          <path d="M102 142 Q114 145 126 142 L124 146 Q114 148 104 146 Z" fill="#FFFFFF" />
          <ellipse cx="114" cy="155" rx="8.5" ry="4" fill="#FF85A1" />
        </g>
      )}

      {m === "thinking" && (
        <g data-expression="thinking">
          <path d="M78 91 Q91 88 104 91" stroke={ink} strokeWidth="2.8" fill="none" strokeLinecap="round" />
          <path d="M124 85 Q137 78 150 86" stroke={ink} strokeWidth="2.8" fill="none" strokeLinecap="round" />
          {[91, 137].map((cx, idx) => (
            <g key={cx}>
              <ellipse cx={cx} cy="113" rx="13" ry="15" fill="#FFFFFF" />
              <ellipse cx={cx + 3} cy="110" rx="9.5" ry="12" fill={`url(#${irisGradId})`} />
              <ellipse cx={cx + 3.5} cy="109" rx="4.5" ry="5.8" fill="#1A1026" />
              <circle cx={cx - 1} cy="104" r="3.6" fill="#FFFFFF" />
              <circle cx={cx + 6.5} cy="115" r="1.8" fill="#FFFFFF" />
              <path
                d={
                  idx === 0
                    ? `M${cx - 14} 107 Q${cx} 95 ${cx + 13} 105`
                    : `M${cx - 13} 105 Q${cx} 95 ${cx + 14} 107`
                }
                stroke={ink}
                strokeWidth={isGirl ? "4.4" : "3.8"}
                fill="none"
                strokeLinecap="round"
              />
              {isGirl && (
                <path
                  d={idx === 0 ? `M${cx - 13} 106 L${cx - 18} 101` : `M${cx + 13} 106 L${cx + 18} 101`}
                  stroke={ink}
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
              )}
              <path d={`M${cx - 8} 127 Q${cx} 129 ${cx + 8} 127`} stroke={ink} strokeWidth="1.5" fill="none" opacity="0.6" />
            </g>
          ))}
          <path d="M106 146 Q116 149 125 143" stroke={ink} strokeWidth="2.6" fill="none" strokeLinecap="round" />
          {/* Clean double-stroked anime sleeve + delicate hand-to-chin */}
          {!headOnly && (
            <g data-pose="thinking-hand">
              <path d="M77 220 Q85 192 94 173" stroke={ink} strokeWidth="20" strokeLinecap="round" fill="none" />
              <path d="M77 220 Q85 192 94 173" stroke={jacketBase} strokeWidth="15" strokeLinecap="round" fill="none" />
              <path
                d="M88 168 C87 156 93 148 97 150 C100 152 98 162 99 165 L107 166 C112 167 111 174 105 175 L102 182 C97 186 89 185 88 176 Z"
                fill={skin}
                stroke={ink}
                strokeWidth="2.3"
                strokeLinejoin="round"
              />
            </g>
          )}
          {!headOnly && (
            <g data-prop="thought-bubble">
              <circle cx="176" cy="70" r="4.5" fill="#FFFFFF" stroke="#6240D9" strokeWidth="2.2" />
              <circle cx="187" cy="58" r="6.5" fill="#FFFFFF" stroke="#6240D9" strokeWidth="2.2" />
              <path
                d="M192 48 C184 48 182 36 190 32 C192 22 206 20 212 27 C222 24 232 34 226 44 C232 52 222 60 212 56 C206 60 194 56 192 48 Z"
                fill="#FFFFFF"
                stroke="#6240D9"
                strokeWidth="2.6"
                strokeLinejoin="round"
              />
              <text
                x="208"
                y="47"
                textAnchor="middle"
                fontSize="19"
                fontWeight="900"
                fill="#6240D9"
                fontFamily="system-ui, sans-serif"
              >
                ؟
              </text>
            </g>
          )}
        </g>
      )}

      {m === "sad" && (
        <g data-expression="sad">
          <path d="M77 96 Q91 93 103 84" stroke={ink} strokeWidth="2.8" fill="none" strokeLinecap="round" />
          <path d="M125 84 Q137 93 151 96" stroke={ink} strokeWidth="2.8" fill="none" strokeLinecap="round" />
          {[91, 137].map((cx, idx) => (
            <g key={cx}>
              <ellipse cx={cx} cy="116" rx="13" ry="13.5" fill="#FFFFFF" />
              <ellipse cx={cx} cy="119" rx="9.5" ry="11" fill={`url(#${irisGradId})`} />
              <ellipse cx={cx} cy="119" rx="4.5" ry="5.5" fill="#1A1026" />
              <circle cx={cx - 4} cy="114" r="3.4" fill="#FFFFFF" />
              <circle cx={cx + 4} cy="123" r="2.2" fill="#E0F2FE" />
              <path d={`M${cx - 10} 126 Q${cx} 131 ${cx + 10} 126`} stroke="#7DD3FC" strokeWidth="3.2" fill="none" strokeLinecap="round" />
              <path
                d={
                  idx === 0
                    ? `M${cx - 14} 112 Q${cx} 105 ${cx + 14} 108 L${cx + 13} 100 Q${cx} 96 ${cx - 13} 102 Z`
                    : `M${cx - 14} 108 Q${cx} 105 ${cx + 14} 112 L${cx + 13} 102 Q${cx} 96 ${cx - 13} 100 Z`
                }
                fill={skin}
              />
              <path
                d={
                  idx === 0
                    ? `M${cx - 14} 112 Q${cx} 105 ${cx + 14} 108`
                    : `M${cx - 14} 108 Q${cx} 105 ${cx + 14} 112`
                }
                stroke={ink}
                strokeWidth="3.8"
                fill="none"
                strokeLinecap="round"
              />
            </g>
          ))}
          <path
            d="M148 126 C153 134 154 140 149 142 C144 144 142 138 145 132 Z"
            fill="#7DD3FC"
            stroke="#0284C7"
            strokeWidth="1.8"
          />
          <circle cx="148" cy="137" r="1.6" fill="#FFFFFF" />
          <path d="M102 152 Q114 140 126 152" stroke={ink} strokeWidth="2.8" fill="none" strokeLinecap="round" />
        </g>
      )}

      {/* Front Hair Layer — Dynamic spiky anime boy hair vs Sleek layered bangs + twin braids girl hair */}
      {isGirl ? (
        <g data-hair="anime-girl-front">
          {/* Twin forward-draped anime braids */}
          <g stroke={ink} strokeWidth="2.3" strokeLinejoin="round">
            {/* Left braid */}
            <path
              d="M64 144 C56 158 52 174 56 190 C50 202 54 218 62 224 C70 218 72 204 68 190 C74 176 74 158 72 144 Z"
              fill={hairBase}
            />
            <path d="M56 164 L71 172 M54 182 L70 190 M54 202 L68 208" stroke={hairDark} strokeWidth="2.4" />
            <path d="M56 220 Q58 242 66 238 Q70 230 66 218 Z" fill={hairBase} />
            <path d="M62 218 L48 212 L50 225 Z M62 218 L76 212 L74 225 Z" fill="#EC4899" />
            <circle cx="62" cy="218" r="4" fill="#F472B6" />
            {/* Right braid */}
            <path
              d="M164 144 C172 158 176 174 172 190 C178 202 174 218 166 224 C158 218 156 204 160 190 C154 176 154 158 156 144 Z"
              fill={hairBase}
            />
            <path d="M172 164 L157 172 M174 182 L158 190 M174 202 L160 208" stroke={hairDark} strokeWidth="2.4" />
            <path d="M162 218 Q158 230 162 238 Q170 242 172 220 Z" fill={hairBase} />
            <path d="M166 218 L152 212 L154 225 Z M166 218 L180 212 L178 225 Z" fill="#EC4899" />
            <circle cx="166" cy="218" r="4" fill="#F472B6" />
          </g>
          {/* Sleek anime center-parted flowing bangs + face-framing strands */}
          <path
            d="M54 126 C50 70 78 40 114 40 C150 40 178 70 174 126 L166 139 L161 100 C154 80 134 72 114 62 C94 72 74 80 67 100 L62 139 Z"
            fill={hairBase}
            stroke={ink}
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          {/* Graceful swept anime center wisps */}
          <path
            d="M106 64 Q103 82 97 91 Q107 84 113 73 Q116 84 122 92 Q122 79 124 65 Z"
            fill={hairBase}
            stroke={ink}
            strokeWidth="2"
            strokeLinejoin="round"
          />
          {/* Signature anime hair halo highlight */}
          <path
            d="M72 70 Q94 56 109 64 M119 64 Q134 56 156 70"
            stroke={hairSheen}
            strokeWidth="4.6"
            fill="none"
            strokeLinecap="round"
            opacity="0.88"
          />
        </g>
      ) : (
        <g data-hair="anime-boy-spiky">
          {/* Sweeping layered spiky anime boy hair */}
          <path
            d="M56 112 L52 84 C56 52 84 36 114 38 C144 36 172 52 176 84 L172 112 L162 94 C156 84 150 78 144 92 C142 78 134 72 124 92 C120 78 114 70 104 94 C100 78 92 74 82 92 C76 80 70 82 64 98 Z"
            fill={hairBase}
            stroke={ink}
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          {/* Dynamic crown anime spike (ahoge) */}
          <path
            d="M106 42 Q119 22 136 30 Q124 38 120 46"
            fill={hairBase}
            stroke={ink}
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          {/* Crisp cel-shaded anime hair sheen */}
          <path
            d="M72 67 L84 60 L96 67 L110 58 L124 66 L138 59 L154 66"
            stroke={hairSheen}
            strokeWidth="4.2"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity="0.88"
          />
        </g>
      )}
    </svg>
  );
}

/**
 * Main themed SVG character renderer for cartoon & anime student themes.
 * Never falls back to retro art for any mood/character combination.
 */
export function ThemedRafiqArt({
  theme,
  character,
  mood,
  outfit,
  className,
  headOnly = false,
  fullBody = false,
}: ThemedRafiqArtProps) {
  if (theme === "anime") {
    return (
      <AnimeCharacterSvg
        character={character}
        mood={mood}
        outfit={outfit}
        className={className}
        headOnly={headOnly}
        fullBody={fullBody}
      />
    );
  }
  return (
    <CartoonCharacterSvg
      character={character}
      mood={mood}
      outfit={outfit}
      className={className}
      headOnly={headOnly}
      fullBody={fullBody}
    />
  );
}
