"use client";

import React from "react";
import {
  appearanceOption,
  resolveAppearance,
  type ChildAppearance,
  type ChildGender,
} from "@/lib/child-profile-core";

/**
 * Procedural site avatar (phase 3): the same appearance catalog the 3D
 * courtyard character uses, drawn as a simple SVG bust. No image assets.
 */
export function StudentAppearanceAvatar({
  appearance,
  gender,
  size = 120,
  label,
}: {
  appearance: ChildAppearance | null | undefined;
  gender: ChildGender | null | undefined;
  size?: number;
  label?: string;
}) {
  const a = resolveAppearance(appearance, gender);
  const skin = appearanceOption("skinTone", a.skinTone).color;
  const hair = appearanceOption("hairColor", a.hairColor).color;
  const eye = appearanceOption("eyes", a.eyes).color;
  const outfit = appearanceOption("outfit", a.outfit);
  const girl = gender === "girl";

  return (
    <svg
      viewBox="0 0 120 120"
      width={size}
      height={size}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      data-testid="student-appearance-avatar"
      data-appearance={`${a.skinTone}/${a.hairStyle}/${a.hairColor}/${a.eyes}/${a.glasses}/${a.outfit}`}
      className="block shrink-0"
    >
      <circle cx="60" cy="60" r="58" fill={outfit.color} opacity="0.16" />
      {/* long hair behind shoulders */}
      {a.hairStyle === "long" && (
        <path d="M32 38 Q28 86 38 98 L82 98 Q92 86 88 38 Q60 22 32 38 Z" fill={hair} />
      )}
      {a.hairStyle === "ponytail" && (
        <path d="M84 30 Q102 44 96 78 Q90 88 84 76 Q88 48 78 36 Z" fill={hair} />
      )}
      {/* torso / outfit */}
      {girl ? (
        <path d="M60 78 L34 112 Q60 118 86 112 Z" fill={outfit.color} />
      ) : (
        <path d="M34 112 Q36 86 60 84 Q84 86 86 112 Z" fill={outfit.color} />
      )}
      <path d="M48 86 Q60 94 72 86 L72 92 Q60 100 48 92 Z" fill={outfit.color2 || "#263D5C"} />
      {/* neck + face */}
      <rect x="53" y="72" width="14" height="14" rx="5" fill={skin} />
      <ellipse cx="60" cy="52" rx="24" ry="26" fill={skin} />
      <circle cx="36" cy="54" r="4.5" fill={skin} />
      <circle cx="84" cy="54" r="4.5" fill={skin} />
      {/* hair top by style */}
      {a.hairStyle === "short" && (
        <path d="M36 50 Q34 24 60 24 Q86 24 84 50 Q74 34 60 36 Q44 34 36 50 Z" fill={hair} />
      )}
      {a.hairStyle === "spiky" && (
        <path
          d="M37 48 L40 28 L48 38 L54 22 L61 36 L69 23 L74 38 L82 29 L83 48 Q72 35 60 36 Q46 35 37 48 Z"
          fill={hair}
        />
      )}
      {a.hairStyle === "curly" && (
        <g fill={hair}>
          <circle cx="42" cy="38" r="10" />
          <circle cx="54" cy="30" r="11" />
          <circle cx="67" cy="30" r="11" />
          <circle cx="79" cy="39" r="10" />
          <circle cx="60" cy="38" r="10" />
        </g>
      )}
      {(a.hairStyle === "long" || a.hairStyle === "ponytail" || a.hairStyle === "bun") && (
        <path d="M36 52 Q34 24 60 24 Q86 24 84 52 Q76 36 60 37 Q44 36 36 52 Z" fill={hair} />
      )}
      {a.hairStyle === "bun" && <circle cx="60" cy="20" r="10" fill={hair} />}
      {girl && a.hairStyle !== "bun" && (
        <g fill={outfit.color2 || "#E86A5A"}>
          <circle cx="82" cy="34" r="4" />
          <circle cx="88" cy="38" r="4" />
        </g>
      )}
      {/* eyes */}
      <circle cx="50" cy="54" r="3.6" fill={eye} />
      <circle cx="70" cy="54" r="3.6" fill={eye} />
      <circle cx="51.2" cy="52.8" r="1.2" fill="#FFFDF9" />
      <circle cx="71.2" cy="52.8" r="1.2" fill="#FFFDF9" />
      {/* brows, nose, smile, cheeks */}
      <path d="M45 47 Q50 45 55 47" stroke={hair} strokeWidth="2" fill="none" strokeLinecap="round" />
      <path d="M65 47 Q70 45 75 47" stroke={hair} strokeWidth="2" fill="none" strokeLinecap="round" />
      <path d="M60 57 Q61.5 61 59.5 63" stroke="#00000033" strokeWidth="1.8" fill="none" strokeLinecap="round" />
      <path d="M52 67 Q60 73 68 67" stroke="#8A4A3A" strokeWidth="2.4" fill="none" strokeLinecap="round" />
      <circle cx="43" cy="63" r="3.4" fill="#E88B7A" opacity="0.55" />
      <circle cx="77" cy="63" r="3.4" fill="#E88B7A" opacity="0.55" />
      {/* glasses */}
      {a.glasses === "round" && (
        <g fill="none" stroke="#333A45" strokeWidth="2.6">
          <circle cx="50" cy="54" r="9" />
          <circle cx="70" cy="54" r="9" />
          <path d="M59 54 L61 54" />
        </g>
      )}
      {a.glasses === "square" && (
        <g fill="none" stroke="#7A4FB5" strokeWidth="2.8">
          <rect x="40" y="45" width="19" height="17" rx="3" />
          <rect x="61" y="45" width="19" height="17" rx="3" />
          <path d="M59 52 L61 52" />
        </g>
      )}
      {a.glasses === "sunglasses" && (
        <g fill="#1C1A18">
          <path d="M39 47 L59 47 L57 61 Q49 65 41 60 Z" />
          <path d="M61 47 L81 47 L79 60 Q71 65 63 61 Z" />
          <rect x="58" y="49" width="4" height="3" />
        </g>
      )}
    </svg>
  );
}
