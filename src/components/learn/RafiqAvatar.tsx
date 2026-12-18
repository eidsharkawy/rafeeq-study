"use client";

import React, { useEffect, useState } from "react";
import thinkingFace from "../../../assets/رفيق بيفكر.webp";
import happyFace from "../../../assets/رفيق فرحان بالإجابة الصح.webp";
import sadFace from "../../../assets/رفيق حزين بالإجابة الغلط.webp";
import girlThinkingFace from "../../../assets/رفيقة بتفكر.webp";
import girlHappyFace from "../../../assets/رفيقة فرحانة بالإجابة الصح.webp";
import girlSadFace from "../../../assets/رفيقة حزينة بالإجابة الغلط.webp";
import boyThinkingBall from "../../../assets/outfits/boy-thinking-outfit-ball.webp";
import boyHappyBall from "../../../assets/outfits/boy-happy-outfit-ball.webp";
import boySadBall from "../../../assets/outfits/boy-sad-outfit-ball.webp";
import boyThinkingRocket from "../../../assets/outfits/boy-thinking-outfit-rocket.webp";
import boyHappyRocket from "../../../assets/outfits/boy-happy-outfit-rocket.webp";
import boySadRocket from "../../../assets/outfits/boy-sad-outfit-rocket.webp";
import boyThinkingPalette from "../../../assets/outfits/boy-thinking-outfit-palette.webp";
import boyHappyPalette from "../../../assets/outfits/boy-happy-outfit-palette.webp";
import boySadPalette from "../../../assets/outfits/boy-sad-outfit-palette.webp";
import girlThinkingBall from "../../../assets/outfits/girl-thinking-outfit-ball.webp";
import girlHappyBall from "../../../assets/outfits/girl-happy-outfit-ball.webp";
import girlSadBall from "../../../assets/outfits/girl-sad-outfit-ball.webp";
import girlThinkingRocket from "../../../assets/outfits/girl-thinking-outfit-rocket.webp";
import girlHappyRocket from "../../../assets/outfits/girl-happy-outfit-rocket.webp";
import girlSadRocket from "../../../assets/outfits/girl-sad-outfit-rocket.webp";
import girlThinkingPalette from "../../../assets/outfits/girl-thinking-outfit-palette.webp";
import girlHappyPalette from "../../../assets/outfits/girl-happy-outfit-palette.webp";
import girlSadPalette from "../../../assets/outfits/girl-sad-outfit-palette.webp";
import { useApp } from "../AppProvider";
import { ChildAvatarBadge } from "../ChildAvatarBadge";
import { ThemedRafiqArt } from "./ThemedRafiqArt";
import { resolveChildAvatar } from "@/lib/child-avatars";
import { parseStudentTheme, type StudentThemeId } from "@/lib/student-themes";
import {
  ACCESSORY_ART,
  THEME_COLORS,
  accessoryBox,
  anchorsFor,
  type EquippedLook,
  type RafiqCharacter,
  type RafiqMood,
} from "@/lib/rafiq-companion-core";

export type { EquippedLook, RafiqMood };

const FACES: Record<RafiqCharacter, Record<RafiqMood, typeof thinkingFace>> = {
  boy: { thinking: thinkingFace, happy: happyFace, sad: sadFace },
  girl: { thinking: girlThinkingFace, happy: girlHappyFace, sad: girlSadFace },
};

/**
 * Full-garment outfit artwork: the whole illustration re-dressed (torso,
 * sleeves and hood recolored with the original shading), so no trace of
 * the old blue hoodie shows under a pasted-on shirt. This is how dress-up
 * games do it — swap the character sprite, don't overlay a badge.
 */
const OUTFIT_FACES: Record<string, Record<RafiqCharacter, Record<RafiqMood, typeof thinkingFace>>> = {
  "outfit-ball": {
    boy: { thinking: boyThinkingBall, happy: boyHappyBall, sad: boySadBall },
    girl: { thinking: girlThinkingBall, happy: girlHappyBall, sad: girlSadBall },
  },
  "outfit-rocket": {
    boy: { thinking: boyThinkingRocket, happy: boyHappyRocket, sad: boySadRocket },
    girl: { thinking: girlThinkingRocket, happy: girlHappyRocket, sad: girlSadRocket },
  },
  "outfit-palette": {
    boy: { thinking: boyThinkingPalette, happy: boyHappyPalette, sad: boySadPalette },
    girl: { thinking: girlThinkingPalette, happy: girlHappyPalette, sad: girlSadPalette },
  },
};

/** Fired by the store after buy/equip so every Rafiq on screen re-dresses. */
export const LOOK_CHANGED_EVENT = "rafiq:look-changed";

interface LookCacheEntry {
  look: EquippedLook;
  at: number;
}
const lookCache = new Map<string, LookCacheEntry>();
const lookInFlight = new Map<string, Promise<EquippedLook | null>>();

/**
 * The active child's equipped store look, shared by the store preview,
 * journey map, levels map and the floating companion. Cached per child
 * for 30s and refreshed instantly when the store changes the outfit.
 */
export function useEquippedLook(enabled = true): EquippedLook {
  const { activeChild } = useApp();
  const childId = activeChild?.id || "";
  const [look, setLook] = useState<EquippedLook>(() =>
    childId ? lookCache.get(childId)?.look || {} : {}
  );

  useEffect(() => {
    if (!enabled || !childId) return;
    let alive = true;
    const load = (force: boolean) => {
      const cached = lookCache.get(childId);
      if (!force && cached && Date.now() - cached.at < 30_000) {
        setLook(cached.look);
        return;
      }
      let pending = lookInFlight.get(childId);
      if (!pending || force) {
        pending = fetch("/api/learn/store", { cache: "no-store" })
          .then((r) => (r.ok ? r.json() : null))
          .then((j) => {
            if (!j) return null;
            const next: EquippedLook = j.equipped || {};
            lookCache.set(childId, { look: next, at: Date.now() });
            return next;
          })
          .catch(() => null)
          .finally(() => {
            if (lookInFlight.get(childId) === pending) lookInFlight.delete(childId);
          });
        lookInFlight.set(childId, pending);
      }
      pending.then((next) => {
        if (alive && next) setLook(next);
      });
    };
    load(false);
    const onChange = () => load(true);
    window.addEventListener(LOOK_CHANGED_EVENT, onChange);
    return () => {
      alive = false;
      window.removeEventListener(LOOK_CHANGED_EVENT, onChange);
    };
  }, [enabled, childId]);

  return look;
}

/** Drawn accessory layers (SVG) — fitted to Rafiq, unlike floating emoji. */
export function AccessoryArt({ itemId }: { itemId: string }) {
  const common = {
    viewBox: undefined as string | undefined,
    className: "block h-full w-full",
    "aria-hidden": true,
    focusable: false,
  };
  switch (itemId) {
    case "hat-cap":
      return (
        <svg {...common} viewBox="0 0 200 132">
          <path d="M28 96 Q34 30 100 26 Q166 30 172 96 Q100 82 28 96 Z" fill="#C44A20" />
          <path d="M100 26 Q78 52 76 88 M100 26 Q122 52 124 88" stroke="#C44A20" strokeWidth="5" fill="none" strokeLinecap="round" />
          <circle cx="100" cy="26" r="9" fill="#F2B705" />
          <path d="M8 104 Q100 84 192 104 Q196 122 168 124 Q100 110 32 124 Q4 122 8 104 Z" fill="#2457A7" />
          <path d="M62 58 l6 12 13 2 -9 9 2 13 -12 -6 -12 6 2 -13 -9 -9 13 -2 Z" fill="#FFF3D6" transform="translate(38,-6) scale(0.9)" />
        </svg>
      );
    case "hat-crown":
      return (
        <svg {...common} viewBox="0 0 200 128">
          <path d="M22 108 L14 38 L62 74 L100 20 L138 74 L186 38 L178 108 Q100 122 22 108 Z" fill="#F2B705" stroke="#D99A06" strokeWidth="4" strokeLinejoin="round" />
          <circle cx="14" cy="34" r="10" fill="#F7C948" stroke="#D99A06" strokeWidth="3" />
          <circle cx="100" cy="16" r="11" fill="#F7C948" stroke="#D99A06" strokeWidth="3" />
          <circle cx="186" cy="34" r="10" fill="#F7C948" stroke="#D99A06" strokeWidth="3" />
          <rect x="24" y="96" width="152" height="18" rx="8" fill="#E6A817" />
          <circle cx="58" cy="84" r="9" fill="#C93B3B" />
          <circle cx="100" cy="76" r="11" fill="#2457A7" />
          <circle cx="142" cy="84" r="9" fill="#146B5E" />
        </svg>
      );
    case "hat-grad":
      return (
        <svg {...common} viewBox="0 0 220 138">
          <path d="M62 84 Q66 118 110 120 Q154 118 158 84 L110 98 Z" fill="#2B3440" />
          <polygon points="110,18 214,58 110,98 6,58" fill="#1F242B" />
          <polygon points="110,28 192,58 110,88 28,58" fill="#39424F" />
          <path d="M196 64 L196 108" stroke="#F2B705" strokeWidth="6" strokeLinecap="round" />
          <circle cx="196" cy="114" r="10" fill="#F2B705" />
          <circle cx="110" cy="58" r="8" fill="#F2B705" />
        </svg>
      );
    case "hat-party":
      return (
        <svg {...common} viewBox="0 0 160 196">
          <path d="M80 22 L132 168 Q80 186 28 168 Z" fill="#7A4FB5" />
          <path d="M52 104 Q80 118 108 104 L118 134 Q80 150 42 134 Z" fill="#F2B705" />
          <path d="M66 62 Q80 70 94 62 L102 84 Q80 94 58 84 Z" fill="#C44A20" />
          <circle cx="80" cy="20" r="17" fill="#F7C948" />
          <path d="M80 128 l4 9 10 1 -7 7 2 10 -9 -5 -9 5 2 -10 -7 -7 10 -1 Z" fill="#FFF3D6" />
          <ellipse cx="80" cy="172" rx="54" ry="12" fill="#5E3A8C" />
        </svg>
      );
    case "glasses-cool":
      return (
        <svg {...common} viewBox="0 0 240 88">
          <path d="M6 22 L34 30 M234 22 L206 30" stroke="#1F242B" strokeWidth="9" strokeLinecap="round" />
          <rect x="30" y="18" width="76" height="56" rx="24" fill="#1F242B" />
          <rect x="134" y="18" width="76" height="56" rx="24" fill="#1F242B" />
          <path d="M106 34 Q120 24 134 34" stroke="#1F242B" strokeWidth="9" fill="none" strokeLinecap="round" />
          <path d="M44 62 L72 28 M148 62 L176 28" stroke="#5C7CA6" strokeWidth="8" strokeLinecap="round" opacity="0.75" />
        </svg>
      );
    case "glasses-star": {
      const star = (cx: number) =>
        Array.from({ length: 10 }, (_, i) => {
          const r = i % 2 === 0 ? 42 : 20;
          const a = (Math.PI / 5) * i - Math.PI / 2;
          return `${(cx + r * Math.cos(a)).toFixed(1)},${(48 + r * Math.sin(a)).toFixed(1)}`;
        }).join(" ");
      return (
        <svg {...common} viewBox="0 0 240 96">
          <path d="M104 40 Q120 30 136 40" stroke="#D99A06" strokeWidth="8" fill="none" strokeLinecap="round" />
          <polygon points={star(62)} fill="#F2B705" stroke="#D99A06" strokeWidth="4" strokeLinejoin="round" />
          <polygon points={star(178)} fill="#F2B705" stroke="#D99A06" strokeWidth="4" strokeLinejoin="round" />
          <circle cx="62" cy="48" r="15" fill="#1F242B" />
          <circle cx="178" cy="48" r="15" fill="#1F242B" />
          <circle cx="57" cy="43" r="4" fill="#FFF3D6" />
          <circle cx="173" cy="43" r="4" fill="#FFF3D6" />
        </svg>
      );
    }
    case "outfit-rocket":
      return (
        <svg {...common} viewBox="0 0 100 100">
          <circle cx="50" cy="50" r="46" fill="#2457A7" stroke="#FFFDF9" strokeWidth="5" />
          <path d="M50 14 Q66 34 62 58 L38 58 Q34 34 50 14 Z" fill="#FFFDF9" />
          <circle cx="50" cy="38" r="8" fill="#7FC4E8" stroke="#2457A7" strokeWidth="3" />
          <path d="M38 52 L26 68 L40 64 M62 52 L74 68 L60 64" fill="#C44A20" />
          <path d="M44 62 Q50 82 56 62 Q50 68 44 62 Z" fill="#F2B705" />
        </svg>
      );
    case "outfit-ball":
      return (
        <svg {...common} viewBox="0 0 100 100">
          <circle cx="50" cy="50" r="46" fill="#FFFDF9" stroke="#1F242B" strokeWidth="5" />
          <polygon points="50,32 67,44 61,64 39,64 33,44" fill="#1F242B" />
          <path d="M50 32 V14 M67 44 L84 36 M61 64 L72 80 M39 64 L28 80 M33 44 L16 36" stroke="#1F242B" strokeWidth="5" strokeLinecap="round" />
        </svg>
      );
    case "outfit-palette":
      return (
        <svg {...common} viewBox="0 0 100 100">
          <circle cx="50" cy="50" r="46" fill="#FFF3D6" stroke="#C44A20" strokeWidth="5" />
          <circle cx="34" cy="36" r="10" fill="#C44A20" />
          <circle cx="58" cy="28" r="10" fill="#F2B705" />
          <circle cx="72" cy="50" r="10" fill="#146B5E" />
          <circle cx="48" cy="58" r="10" fill="#2457A7" />
          <circle cx="66" cy="72" r="8" fill="#FFFDF9" stroke="#C44A20" strokeWidth="3" />
        </svg>
      );
    default:
      return null;
  }
}

export type RafiqPose = "idle" | "celebrate" | "encourage" | "point";

const POSE_CLASS: Record<RafiqPose, string> = {
  idle: "rafiq-idle",
  celebrate: "rafiq-pose-celebrate",
  encourage: "rafiq-pose-encourage",
  point: "rafiq-pose-point",
};

/**
 * Rafiq wearing his equipped store accessories. The box keeps the
 * illustration's own aspect ratio (className sets the width only) and
 * every layer is positioned in % from measured anchors, so the cap
 * sits ON his head at any size — floating, journey, levels or store.
 * Pass `equipped` to control the look (store preview), or omit it to
 * auto-load the active child's equipped items.
 */
/**
 * Seamless lower-body SVG composed under the Retro bust artwork in school-world.
 * Coordinates are measured against assets/رفيق *.webp & assets/outfits/*-happy-*.webp:
 *  - left sleeve bottom spans x=9..27
 *  - torso bottom spans x=27.5..71.5 (center cx=49.5)
 */
function RetroLowerBodySvg({
  character,
  outfit,
  layer,
}: {
  character: RafiqCharacter;
  outfit?: string;
  layer: "legs" | "hem";
}) {
  const isGirl = character === "girl";
  const isBall = outfit === "outfit-ball";
  const isRocket = outfit === "outfit-rocket";
  const isPalette = outfit === "outfit-palette";

  const ink = "#3D2618";
  const skin = "#E69964";
  const skinShade = "#CE7C47";

  const topColor = isBall
    ? "#1F1F1F"
    : isRocket
      ? "#E8EFFF"
      : isPalette
        ? "#B05934"
        : "#2C74B0";
  const topRib = isBall
    ? "#141414"
    : isRocket
      ? "#2457A7"
      : isPalette
        ? "#8B4020"
        : "#215A8E";
  const topEdge = isBall
    ? "#111317"
    : isRocket
      ? "#7D95B8"
      : isPalette
        ? "#6E3116"
        : "#19456E";

  if (layer === "hem") {
    return (
      <svg
        viewBox="0 0 100 18"
        className="pointer-events-none absolute left-0 w-full overflow-visible select-none"
        style={{ top: "97.5%", zIndex: 11 }}
        aria-hidden="true"
        focusable="false"
        data-retro-full-body-hem={outfit || "default"}
      >
        {/* Left sleeve soft finish + hand */}
        <path
          d="M9.2 0 L26.5 0 L22.8 6.4 Q16 8.2 9.4 5.6 Z"
          fill={topColor}
        />
        <path
          d="M9.4 4.8 Q16 7.4 22.8 5.6"
          fill="none"
          stroke={isBall ? "#1FA87A" : topRib}
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        <path
          d="M9.2 0 L9.4 5.6 Q16 8.2 22.8 6.4 L26.5 0"
          fill="none"
          stroke={topEdge}
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        <ellipse cx="15.2" cy="9.6" rx="4.2" ry="3.8" fill={skin} stroke={ink} strokeWidth="1.2" />

        {/* Torso curved bottom hem (no top stroke -> blends invisibly into bust art) */}
        <path
          d="M27.6 0 L71.6 0 L70.8 6.6 Q49.6 10.6 28.4 6.6 Z"
          fill={topColor}
        />
        {isBall && (
          <>
            <path d="M31.2 0 L31.6 7.4" stroke="#1FA87A" strokeWidth="2.1" />
            <path d="M34.8 0 L35.1 7.8" stroke="#34D399" strokeWidth="1.1" />
            <path d="M68 0 L67.6 7.4" stroke="#1FA87A" strokeWidth="2.1" />
            <path d="M64.4 0 L64.1 7.8" stroke="#34D399" strokeWidth="1.1" />
          </>
        )}
        <path
          d="M28.6 4.8 Q49.6 8.6 70.6 4.8 L70.4 7.2 Q49.6 10.8 28.8 7.2 Z"
          fill={topRib}
        />
        {isRocket && (
          <rect x="46.4" y="4.8" width="6.4" height="3.8" rx="1.2" fill="#EA580C" stroke={ink} strokeWidth="0.9" />
        )}
        <path
          d="M27.8 0 L28.4 6.8 Q49.6 10.8 70.8 6.8 L71.4 0"
          fill="none"
          stroke={topEdge}
          strokeWidth="1.25"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  const bottomBase = isBall
    ? "#1B1E23"
    : isRocket
      ? "#E8EFFF"
      : isPalette
        ? "#3B4E6B"
        : isGirl
          ? "#39578A"
          : "#2B4D7E";
  const bottomShade = isBall
    ? "#111317"
    : isRocket
      ? "#C7D7F2"
      : isPalette
        ? "#29384F"
        : isGirl
          ? "#283F69"
          : "#1E375D";
  const shoeMain = isBall
    ? "#1B1E23"
    : isRocket
      ? "#D95D24"
      : isPalette
        ? "#2457A7"
        : isGirl
          ? "#D95B7A"
          : "#C44A20";
  const shoeAccent = isBall
    ? "#1FA87A"
    : isRocket
      ? "#2457A7"
      : "#FFF8EC";
  const isLongPants = isRocket || (isPalette && !isGirl);
  const isSkirt = isGirl && !isBall && !isRocket;

  return (
    <svg
      viewBox="0 0 100 46"
      className="pointer-events-none absolute left-0 w-full overflow-visible select-none"
      style={{ top: "96%", zIndex: 9 }}
      aria-hidden="true"
      focusable="false"
      data-retro-full-body-legs={outfit || "default"}
    >
      {/* Left leg + retro sneaker */}
      <g className="rafiq-world-leg-left" style={{ transformOrigin: "40px 13px" }}>
        <rect
          x="35.6"
          y="13"
          width="8.8"
          height="24.5"
          rx="4"
          fill={isLongPants ? bottomBase : skin}
          stroke={ink}
          strokeWidth="1.35"
        />
        {!isLongPants && (
          <>
            <rect x="41.2" y="14" width="2.4" height="16" rx="1" fill={skinShade} opacity="0.45" />
            <rect x="35.6" y="29" width="8.8" height="8.5" rx="1.6" fill="#FFFDF9" stroke={ink} strokeWidth="1.25" />
            {isBall && <rect x="36.2" y="31" width="7.6" height="2" fill="#1FA87A" />}
          </>
        )}
        {isRocket && (
          <rect x="36" y="24" width="8" height="3.2" rx="1" fill="#2457A7" stroke={ink} strokeWidth="0.9" />
        )}
        <path
          d="M33.4 37.8 C33.4 35.4 45.6 35.4 48.2 39.2 C49.4 41.2 48.6 44.2 45.2 44.2 L34.4 44.2 C32.4 44.2 32 40 33.4 37.8 Z"
          fill={shoeMain}
          stroke={ink}
          strokeWidth="1.35"
          strokeLinejoin="round"
        />
        <path d="M33.6 42.4 L47.4 42.4" stroke="#FFF8EC" strokeWidth="1.7" strokeLinecap="round" />
        <path d="M41.8 38.6 L45.4 40.2" stroke={shoeAccent} strokeWidth="1.4" strokeLinecap="round" />
      </g>

      {/* Right leg + retro sneaker */}
      <g className="rafiq-world-leg-right" style={{ transformOrigin: "59px 13px" }}>
        <rect
          x="54.6"
          y="13"
          width="8.8"
          height="24.5"
          rx="4"
          fill={isLongPants ? bottomBase : skin}
          stroke={ink}
          strokeWidth="1.35"
        />
        {!isLongPants && (
          <>
            <rect x="60.2" y="14" width="2.4" height="16" rx="1" fill={skinShade} opacity="0.45" />
            <rect x="54.6" y="29" width="8.8" height="8.5" rx="1.6" fill="#FFFDF9" stroke={ink} strokeWidth="1.25" />
            {isBall && <rect x="55.2" y="31" width="7.6" height="2" fill="#1FA87A" />}
          </>
        )}
        {isRocket && (
          <rect x="55" y="24" width="8" height="3.2" rx="1" fill="#2457A7" stroke={ink} strokeWidth="0.9" />
        )}
        <path
          d="M52.4 37.8 C52.4 35.4 64.6 35.4 67.2 39.2 C68.4 41.2 67.6 44.2 64.2 44.2 L53.4 44.2 C51.4 44.2 51 40 52.4 37.8 Z"
          fill={shoeMain}
          stroke={ink}
          strokeWidth="1.35"
          strokeLinejoin="round"
        />
        <path d="M52.6 42.4 L66.4 42.4" stroke="#FFF8EC" strokeWidth="1.7" strokeLinecap="round" />
        <path d="M60.8 38.6 L64.4 40.2" stroke={shoeAccent} strokeWidth="1.4" strokeLinecap="round" />
      </g>

      {/* Shorts / pleated skirt covering hip pivots cleanly */}
      {isSkirt ? (
        <g>
          <path
            d="M30 4 L69 4 L73.5 22.8 Q49.5 26 25.5 22.8 Z"
            fill={bottomBase}
            stroke={ink}
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <path d="M30 4 L38 4 L35 23 L25.5 22.8 Z" fill={bottomShade} opacity="0.5" />
          <path
            d="M39.5 8 L37 22.8 M49.5 8 L49.5 24 M59.5 8 L62 22.8"
            stroke={ink}
            strokeWidth="1"
            opacity="0.45"
            strokeLinecap="round"
          />
          <path
            d="M27.2 19.6 Q49.5 22.6 71.8 19.6"
            fill="none"
            stroke={isPalette ? "#FFF3D6" : "#EF7C9C"}
            strokeWidth="1.9"
            strokeLinecap="round"
          />
        </g>
      ) : (
        <g>
          <path
            d="M29.6 4 L69.4 4 L70.8 22.4 L52.6 22.4 L49.5 16.4 L46.4 22.4 L28.2 22.4 Z"
            fill={bottomBase}
            stroke={ink}
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <path d="M30 4.5 L38 4.5 L37.2 21.8 L28.8 21.8 Z" fill={bottomShade} opacity="0.5" />
          {isBall && (
            <>
              <path d="M31.6 7 L30.8 21" stroke="#1FA87A" strokeWidth="2.1" strokeLinecap="round" />
              <path d="M67.4 7 L68.2 21" stroke="#1FA87A" strokeWidth="2.1" strokeLinecap="round" />
            </>
          )}
        </g>
      )}
    </svg>
  );
}

export function RafiqAvatar({
  mood = "happy",
  equipped,
  character,
  studentTheme,
  className = "w-20",
  showChild = false,
  bob = false,
  idle = true,
  pose,
  fullBody = false,
}: {
  mood?: RafiqMood;
  equipped?: EquippedLook;
  /** Override the active child's chosen character (store preview / picker). */
  character?: RafiqCharacter;
  /** Override the active student visual theme (settings theme preview cards / tests). */
  studentTheme?: StudentThemeId;
  /** width utility only, e.g. "w-16 sm:w-20" — height follows the art */
  className?: string;
  showChild?: boolean;
  bob?: boolean;
  /** Subtle GPU-cheap breathing/sway when idle (off under prefers-reduced-motion). */
  idle?: boolean;
  /** Expressive CSS motion pose for key moments (celebrate / encourage / point / idle). */
  pose?: RafiqPose;
  /** Render full-body character with legs & shoes (used in `/school-world` courtyard). */
  fullBody?: boolean;
}) {
  const { activeChild, character: chosenCharacter, studentTheme: activeStudentTheme } = useApp();
  const characterId = character ?? chosenCharacter;
  const effectiveTheme = parseStudentTheme(studentTheme ?? activeStudentTheme);
  const autoLook = useEquippedLook(equipped === undefined);
  const look = equipped ?? autoLook;
  const anchors = anchorsFor(characterId, mood, effectiveTheme);
  const themeColor = look.theme ? THEME_COLORS[look.theme] : undefined;
  const childAvatar = showChild ? activeChild?.avatar?.trim() : "";
  const childSpec = childAvatar ? resolveChildAvatar(childAvatar) : null;
  const skipDuplicateChildBadge =
    effectiveTheme !== "retro" &&
    childSpec !== null &&
    ((childSpec.kind === "rafiq" && characterId === "boy") ||
      (childSpec.kind === "rafiqa" && characterId === "girl"));
  const showChildBadge = Boolean(childAvatar) && !skipDuplicateChildBadge;

  // Reaction motion (jump on happy, wiggle on sad) lives on ONE wrapper
  // holding the illustration AND every accessory layer, so the cap /
  // crown / glasses / outfit badge move with Rafiq — same timing, same
  // tilt — instead of staying pinned while he moves underneath them.
  // The gentle bob uses the same wrapper for the same reason.
  const [prevMood, setPrevMood] = useState<RafiqMood | null>(null);
  const [reaction, setReaction] = useState<{ key: number; cls: string } | null>(null);
  // ضبط أثناء الـrender عند تغيّر المزاج (نمط React الرسمي): ردّ الفعل يبدأ
  // فوراً مع أول رسم للمزاج الجديد، بنفس توقيت الـeffect القديم عملياً.
  if (prevMood !== mood) {
    const prev = prevMood;
    setPrevMood(mood);
    if (prev !== null && (mood === "happy" || mood === "sad")) {
      setReaction((r) => ({ key: (r?.key ?? 0) + 1, cls: mood === "happy" ? "rafiq-pop" : "rafiq-wiggle" }));
    }
  }
  useEffect(() => {
    if (!reaction) return;
    const timer = window.setTimeout(() => setReaction(null), 700);
    return () => window.clearTimeout(timer);
  }, [reaction]);
  const motionClass = reaction
    ? reaction.cls
    : pose
      ? POSE_CLASS[pose]
      : bob
        ? "rafiq-bob"
        : idle
          ? "rafiq-idle"
          : "";

  const layer = (itemId: string | undefined, z: number) => {
    if (!itemId || !ACCESSORY_ART[itemId]) return null;
    const box = accessoryBox(itemId, mood, characterId, effectiveTheme);
    if (!box) return null;
    return (
      <span
        key={itemId}
        data-accessory={itemId}
        className="pointer-events-none absolute select-none"
        style={{
          left: `${box.left}%`,
          top: `${box.top}%`,
          width: `${box.width}%`,
          height: `${box.height}%`,
          transform: `rotate(${box.rotate}deg)`,
          zIndex: z,
        }}
      >
        <AccessoryArt itemId={itemId} />
      </span>
    );
  };

  const bustBox = (
    <span
      className={`relative inline-block shrink-0 self-start align-top [container-type:inline-size] ${fullBody ? "w-full" : className}`.trim()}
      style={{ aspectRatio: `${anchors.aspect}` }}
    >
      <span
        key={reaction?.key ?? 0}
        data-rafiq-motion={motionClass || undefined}
        className={`absolute inset-0 ${motionClass}`.trim()}
      >
      {themeColor && (
        <span
          aria-hidden="true"
          className="absolute rounded-full"
          style={{
            insetInline: "4%",
            top: "6%",
            bottom: "1%",
            background: `radial-gradient(circle at 50% 38%, ${themeColor}33, ${themeColor}14 68%, transparent 72%)`,
            boxShadow: `inset 0 0 0 3px ${themeColor}55`,
          }}
        />
      )}
      {effectiveTheme === "retro" ? (
        <>
          {fullBody && (
            <RetroLowerBodySvg
              character={characterId}
              outfit={look.outfit}
              layer="legs"
            />
          )}
          <img
            src={(look.outfit && OUTFIT_FACES[look.outfit]?.[characterId][mood].src) || FACES[characterId][mood].src}
            alt=""
            aria-hidden="true"
            draggable={false}
            className="absolute inset-0 h-full w-full select-none"
            style={{ zIndex: 10 }}
          />
          {fullBody && (
            <RetroLowerBodySvg
              character={characterId}
              outfit={look.outfit}
              layer="hem"
            />
          )}
        </>
      ) : (
        <span className="absolute inset-0 block h-full w-full select-none" style={{ zIndex: 10 }}>
          <ThemedRafiqArt
            theme={effectiveTheme}
            character={characterId}
            mood={mood}
            outfit={look.outfit}
            fullBody={fullBody}
          />
        </span>
      )}
      {effectiveTheme === "retro" && look.outfit !== "outfit-ball" && layer(look.outfit, 20)}
      {layer(look.glasses, 30)}
      {layer(look.hat, 40)}
      {showChildBadge ? (
        <span
          data-child-badge-theme={effectiveTheme}
          className="absolute flex items-center justify-center rounded-full shadow-sm select-none"
          style={
            effectiveTheme === "retro"
              ? {
                  width: "32%",
                  aspectRatio: "1",
                  bottom: "-2%",
                  insetInlineStart: "-4%",
                  zIndex: 50,
                }
              : {
                  width: "30%",
                  aspectRatio: "1",
                  bottom: "-6%",
                  insetInlineStart: "-10%",
                  boxShadow: "0 0 0 2px var(--bg-surface)",
                  zIndex: 50,
                }
          }
        >
          <ChildAvatarBadge
            avatar={childAvatar}
            size="fill"
            label={`صورة ${activeChild?.name || "الطفل"}`}
          />
        </span>
      ) : null}
      </span>
    </span>
  );

  if (!fullBody) {
    return bustBox;
  }

  return (
    <span
      data-rafiq-full-body="true"
      className={`relative inline-flex flex-col shrink-0 self-start align-top ${className}`.trim()}
    >
      {bustBox}
      {/* Reserve exact lower-body height so shoes land cleanly on top of the courtyard shadow */}
      <span
        aria-hidden="true"
        className="pointer-events-none block w-full"
        style={{ aspectRatio: effectiveTheme === "retro" ? "100 / 41" : "100 / 41" }}
      />
    </span>
  );
}
