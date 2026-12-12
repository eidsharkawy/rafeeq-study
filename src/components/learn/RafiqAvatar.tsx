"use client";

import React, { useEffect, useRef, useState } from "react";
import thinkingFace from "../../../assets/رفيق بيفكر.webp";
import happyFace from "../../../assets/رفيق فرحان بالإجابة الصح.webp";
import sadFace from "../../../assets/رفيق حزين بالإجابة الغلط.webp";
import girlThinkingFace from "../../../assets/رفيقة بتفكر.webp";
import girlHappyFace from "../../../assets/رفيقة فرحانة بالإجابة الصح.webp";
import girlSadFace from "../../../assets/رفيقة حزينة بالإجابة الغلط.webp";
import { useApp } from "../AppProvider";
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
        <svg {...common} viewBox="0 0 220 82">
          {/* أكمام وجسم بدلة رائد الفضاء البيضاء */}
          <path
            d="M42 12 L8 34 L22 54 L46 42 L48 78 Q110 82 172 78 L174 42 L198 54 L212 34 L178 12 Q144 4 110 4 Q76 4 42 12 Z"
            fill="#F8FAFC"
            stroke="#64748B"
            strokeWidth="3.2"
            strokeLinejoin="round"
          />
          {/* شرائط أكتاف وأساور فضائية زرقاء */}
          <path d="M16 32 L30 50 M190 50 L204 32" stroke="#2457A7" strokeWidth="6" strokeLinecap="round" />
          <path d="M52 14 L70 30 M168 14 L150 30" stroke="#C44A20" strokeWidth="5.5" strokeLinecap="round" />
          {/* طوق الخوذة المعدني عند الياقة */}
          <ellipse cx="110" cy="11" rx="36" ry="8" fill="#CBD5E1" stroke="#475569" strokeWidth="3" />
          {/* وحدة التحكم الفضائية على الصدر */}
          <rect x="86" y="24" width="48" height="32" rx="8" fill="#E2E8F0" stroke="#475569" strokeWidth="2.5" />
          <rect x="93" y="30" width="16" height="10" rx="3" fill="#7FC4E8" stroke="#2457A7" strokeWidth="1.8" />
          <circle cx="119" cy="35" r="4" fill="#C44A20" />
          <circle cx="127" cy="35" r="4" fill="#146B5E" />
          <rect x="93" y="45" width="34" height="5" rx="2.5" fill="#F2B705" />
          {/* حزام البدلة */}
          <rect x="49" y="63" width="122" height="10" rx="4" fill="#2457A7" />
          <rect x="99" y="61" width="22" height="14" rx="4" fill="#F2B705" stroke="#D99A06" strokeWidth="2" />
        </svg>
      );
    case "outfit-ball":
      return (
        <svg {...common} viewBox="0 0 220 82">
          {/* تيشيرت الكورة المقلم بأكمام */}
          <path
            d="M44 10 L10 34 L24 54 L48 40 L50 78 Q110 82 170 78 L172 40 L196 54 L210 34 L176 10 Q142 4 110 4 Q78 4 44 10 Z"
            fill="#146B5E"
            stroke="#0F4E45"
            strokeWidth="3.2"
            strokeLinejoin="round"
          />
          {/* خطوط رياضية بيضاء */}
          <path d="M68 10 V77 M90 8 V78 M130 8 V78 M152 10 V77" stroke="#FFFDF9" strokeWidth="8" opacity="0.24" />
          {/* ياقة رياضية على شكل V */}
          <path d="M84 6 L110 26 L136 6" fill="#F2B705" stroke="#0F4E45" strokeWidth="2.8" strokeLinejoin="round" />
          <path d="M18 32 L32 49 M202 32 L188 49" stroke="#F2B705" strokeWidth="5.5" strokeLinecap="round" />
          {/* رقم 10 + نجمة البطل على الصدر */}
          <text x="110" y="55" textAnchor="middle" fill="#FFFDF9" fontSize="24" fontWeight="900" fontFamily="sans-serif">
            10
          </text>
          <polygon points="150,24 153,31 160,31 154,35 156,42 150,38 144,42 146,35 140,31 147,31" fill="#F2B705" />
          {/* كرة صغيرة كرتونية على الشمال */}
          <circle cx="72" cy="34" r="9.5" fill="#FFFDF9" stroke="#1F242B" strokeWidth="2.2" />
          <polygon points="72,29 76,32 74,37 70,37 68,32" fill="#1F242B" />
        </svg>
      );
    case "outfit-palette":
      return (
        <svg {...common} viewBox="0 0 220 82">
          {/* تيشيرت الفنان الأصفر الفاتح + مريلة الرسم الملونة */}
          <path
            d="M44 10 L10 34 L24 54 L48 40 L50 78 Q110 82 170 78 L172 40 L196 54 L210 34 L176 10 Q142 4 110 4 Q78 4 44 10 Z"
            fill="#FFF3D6"
            stroke="#C44A20"
            strokeWidth="3.2"
            strokeLinejoin="round"
          />
          {/* مريلة الفنان */}
          <path d="M74 14 L84 14 V28 H136 V14 L146 14 L154 78 Q110 82 66 78 Z" fill="#C44A20" stroke="#8E3414" strokeWidth="2.6" strokeLinejoin="round" />
          {/* ألوان متناثرة كرتونية */}
          <circle cx="88" cy="40" r="6" fill="#F2B705" />
          <circle cx="132" cy="36" r="5.5" fill="#7FC4E8" />
          <circle cx="126" cy="54" r="5" fill="#A7F3D0" />
          {/* جيب فيه فرش ألوان */}
          <path d="M90 48 H130 V66 Q110 71 90 66 Z" fill="#FFFDF9" stroke="#8E3414" strokeWidth="2.2" />
          <path d="M99 48 L95 34 M110 48 L110 32 M121 48 L125 34" stroke="#8A5A2B" strokeWidth="3.4" strokeLinecap="round" />
          <circle cx="95" cy="33" r="3.8" fill="#2457A7" />
          <circle cx="110" cy="31" r="3.8" fill="#146B5E" />
          <circle cx="125" cy="33" r="3.8" fill="#F2B705" />
        </svg>
      );
    default:
      return null;
  }
}

/**
 * Rafiq wearing his equipped store accessories. The box keeps the
 * illustration's own aspect ratio (className sets the width only) and
 * every layer is positioned in % from measured anchors, so the cap
 * sits ON his head at any size — floating, journey, levels or store.
 * Pass `equipped` to control the look (store preview), or omit it to
 * auto-load the active child's equipped items.
 */
export function RafiqAvatar({
  mood = "happy",
  equipped,
  character,
  className = "w-20",
  showChild = false,
  bob = false,
}: {
  mood?: RafiqMood;
  equipped?: EquippedLook;
  /** Override the active child's chosen character (store preview / picker). */
  character?: RafiqCharacter;
  /** width utility only, e.g. "w-16 sm:w-20" — height follows the art */
  className?: string;
  showChild?: boolean;
  bob?: boolean;
}) {
  const { activeChild, character: chosenCharacter } = useApp();
  const characterId = character ?? chosenCharacter;
  const autoLook = useEquippedLook(equipped === undefined);
  const look = equipped ?? autoLook;
  const anchors = anchorsFor(characterId, mood);
  const themeColor = look.theme ? THEME_COLORS[look.theme] : undefined;
  const childAvatar = showChild ? activeChild?.avatar?.trim() : "";

  // Reaction motion (jump on happy, wiggle on sad) lives on ONE wrapper
  // holding the illustration AND every accessory layer, so the cap /
  // crown / glasses / outfit badge move with Rafiq — same timing, same
  // tilt — instead of staying pinned while he moves underneath them.
  // The gentle bob uses the same wrapper for the same reason.
  const prevMood = useRef<RafiqMood | null>(null);
  const [reaction, setReaction] = useState<{ key: number; cls: string } | null>(null);
  useEffect(() => {
    const prev = prevMood.current;
    prevMood.current = mood;
    if (prev === null || prev === mood) return;
    if (mood !== "happy" && mood !== "sad") return;
    setReaction((r) => ({ key: (r?.key ?? 0) + 1, cls: mood === "happy" ? "rafiq-pop" : "rafiq-wiggle" }));
    const timer = window.setTimeout(() => setReaction(null), 650);
    return () => window.clearTimeout(timer);
  }, [mood]);
  const motionClass = reaction ? reaction.cls : bob ? "rafiq-bob" : "";

  const layer = (itemId: string | undefined, z: number) => {
    if (!itemId || !ACCESSORY_ART[itemId]) return null;
    const box = accessoryBox(itemId, mood, characterId);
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

  return (
    <span
      className={`relative inline-block shrink-0 self-start align-top [container-type:inline-size] ${className}`.trim()}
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
      <img
        src={FACES[characterId][mood].src}
        alt=""
        aria-hidden="true"
        draggable={false}
        className="absolute inset-0 h-full w-full select-none"
        style={{ zIndex: 10 }}
      />
      {layer(look.outfit, 20)}
      {layer(look.glasses, 30)}
      {layer(look.hat, 40)}
      {childAvatar ? (
        <span
          role="img"
          aria-label={`صورة ${activeChild?.name || "الطفل"}`}
          className="absolute flex items-center justify-center rounded-full border-2 border-[#E4D9C8] bg-[#FFFDF9] shadow-sm select-none"
          style={{
            width: "32%",
            aspectRatio: "1",
            bottom: "-2%",
            insetInlineStart: "-4%",
            fontSize: "17cqw",
            lineHeight: 1,
            zIndex: 50,
          }}
        >
          {childAvatar}
        </span>
      ) : null}
      </span>
    </span>
  );
}
