"use client";

import React from "react";
import rafiqFace from "../../assets/rafiq-brand-face.webp";
import rafiqaFace from "../../assets/rafiqa-brand-face.webp";
import {
  isKnownChildAvatar,
  resolveChildAvatar,
  type ChildAvatarKind,
} from "@/lib/child-avatars";
import { useApp } from "./AppProvider";
import { ThemedRafiqArt } from "./learn/ThemedRafiqArt";

export type ChildAvatarSize = "xs" | "sm" | "md" | "lg" | "xl" | "fill";

const SIZE_MAP: Record<ChildAvatarSize, string> = {
  xs: "w-5 h-5",
  sm: "w-6 h-6",
  md: "w-8 h-8",
  lg: "w-11 h-11",
  xl: "w-14 h-14",
  fill: "w-full h-full",
};

function AvatarSvg({ kind }: { kind: Exclude<ChildAvatarKind, "rafiq" | "rafiqa"> }) {
  const common = {
    viewBox: "0 0 64 64",
    className: "w-full h-full block",
    "aria-hidden": true,
    focusable: false,
  };

  switch (kind) {
    case "lion":
      // Warm illustrated Rafiq-world lion cub matching Rafiq's palette & soft cartoon line weight
      return (
        <svg {...common}>
          {/* Warm terracotta mane petals */}
          <circle cx="32" cy="34" r="24" fill="#C44A20" />
          <circle cx="16" cy="20" r="8" fill="#C44A20" />
          <circle cx="48" cy="20" r="8" fill="#C44A20" />
          <circle cx="11" cy="34" r="7.5" fill="#C44A20" />
          <circle cx="53" cy="34" r="7.5" fill="#C44A20" />
          <circle cx="18" cy="48" r="7.5" fill="#C44A20" />
          <circle cx="46" cy="48" r="7.5" fill="#C44A20" />
          <circle cx="32" cy="12" r="8" fill="#C44A20" />
          {/* Inner mane highlight */}
          <circle cx="32" cy="34" r="20.5" fill="#A63C17" />
          {/* Ears */}
          <circle cx="19" cy="21" r="6" fill="#E6A817" stroke="#5A2A14" strokeWidth="2" />
          <circle cx="19" cy="21" r="3" fill="#F2C88B" />
          <circle cx="45" cy="21" r="6" fill="#E6A817" stroke="#5A2A14" strokeWidth="2" />
          <circle cx="45" cy="21" r="3" fill="#F2C88B" />
          {/* Warm golden-tan face */}
          <circle cx="32" cy="35" r="16.5" fill="#F2B857" stroke="#5A2A14" strokeWidth="2" />
          {/* Soft cream muzzle */}
          <ellipse cx="32" cy="41.5" rx="9.5" ry="6.5" fill="#FAF0DC" />
          {/* Expressive Rafiq-style eyes */}
          <circle cx="25.5" cy="32" r="3.6" fill="#3B2012" />
          <circle cx="38.5" cy="32" r="3.6" fill="#3B2012" />
          <circle cx="24.5" cy="30.8" r="1.2" fill="#FFFDF9" />
          <circle cx="37.5" cy="30.8" r="1.2" fill="#FFFDF9" />
          {/* Friendly nose & smile */}
          <path d="M29.2 38.2 Q32 36.8 34.8 38.2 L32 41.2 Z" fill="#6E2E16" />
          <path d="M28 43.2 Q32 46.5 36 43.2" stroke="#5A2A14" strokeWidth="2" fill="none" strokeLinecap="round" />
          {/* Rosy cheeks */}
          <circle cx="21" cy="38.5" r="2.2" fill="#E07A52" opacity="0.55" />
          <circle cx="43" cy="38.5" r="2.2" fill="#E07A52" opacity="0.55" />
        </svg>
      );
    case "fox":
      return (
        <svg {...common}>
          <polygon points="14,14 25,26 14,32" fill="#C44A20" stroke="#5A2A14" strokeWidth="2" strokeLinejoin="round" />
          <polygon points="50,14 39,26 50,32" fill="#C44A20" stroke="#5A2A14" strokeWidth="2" strokeLinejoin="round" />
          <ellipse cx="32" cy="37" rx="18" ry="15" fill="#D95D2B" stroke="#5A2A14" strokeWidth="2" />
          <path d="M16 39 Q24 34 32 45 Q40 34 48 39 Q44 52 32 52 Q20 52 16 39 Z" fill="#FAF6EE" />
          <circle cx="25" cy="34" r="3.2" fill="#3B2012" />
          <circle cx="39" cy="34" r="3.2" fill="#3B2012" />
          <circle cx="24" cy="32.8" r="1.1" fill="#FFFDF9" />
          <circle cx="38" cy="32.8" r="1.1" fill="#FFFDF9" />
          <circle cx="32" cy="42" r="2.6" fill="#3B2012" />
        </svg>
      );
    case "panda":
      return (
        <svg {...common}>
          <circle cx="17" cy="20" r="7" fill="#2A2F38" />
          <circle cx="47" cy="20" r="7" fill="#2A2F38" />
          <circle cx="32" cy="36" r="17.5" fill="#FFFDF9" stroke="#2A2F38" strokeWidth="2.2" />
          <ellipse cx="24.5" cy="34" rx="5" ry="6" transform="rotate(-12 24.5 34)" fill="#2A2F38" />
          <ellipse cx="39.5" cy="34" rx="5" ry="6" transform="rotate(12 39.5 34)" fill="#2A2F38" />
          <circle cx="25" cy="33" r="1.8" fill="#FFFDF9" />
          <circle cx="39" cy="33" r="1.8" fill="#FFFDF9" />
          <ellipse cx="32" cy="40.5" rx="3" ry="2.1" fill="#2A2F38" />
          <path d="M28.5 44.5 Q32 47.5 35.5 44.5" stroke="#2A2F38" strokeWidth="2" fill="none" strokeLinecap="round" />
        </svg>
      );
    case "butterfly":
      return (
        <svg {...common}>
          <ellipse cx="21" cy="28" rx="12" ry="11" fill="#C44A20" stroke="#5A2A14" strokeWidth="2" />
          <ellipse cx="43" cy="28" rx="12" ry="11" fill="#C44A20" stroke="#5A2A14" strokeWidth="2" />
          <ellipse cx="23" cy="42" rx="9" ry="8" fill="#E6A817" stroke="#5A2A14" strokeWidth="2" />
          <ellipse cx="41" cy="42" rx="9" ry="8" fill="#E6A817" stroke="#5A2A14" strokeWidth="2" />
          <circle cx="20" cy="27" r="4" fill="#FAF6EE" opacity="0.85" />
          <circle cx="44" cy="27" r="4" fill="#FAF6EE" opacity="0.85" />
          <rect x="29" y="20" width="6" height="28" rx="3" fill="#146B5E" stroke="#0E4E44" strokeWidth="1.5" />
          <path d="M30 20 Q26 12 22 14 M34 20 Q38 12 42 14" stroke="#5A2A14" strokeWidth="2" fill="none" strokeLinecap="round" />
        </svg>
      );
    case "rocket":
      return (
        <svg {...common}>
          <path d="M32 10 Q44 24 41 44 L23 44 Q20 24 32 10 Z" fill="#FFFDF9" stroke="#1F242B" strokeWidth="2.2" strokeLinejoin="round" />
          <path d="M32 10 Q38 17 39.5 23 L24.5 23 Q26 17 32 10 Z" fill="#C44A20" />
          <circle cx="32" cy="31" r="5.5" fill="#146B5E" stroke="#1F242B" strokeWidth="2" />
          <path d="M23 36 L14 48 L24 44 M41 36 L50 48 L40 44" fill="#C44A20" stroke="#1F242B" strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M27 46 Q32 58 37 46 Z" fill="#E6A817" />
        </svg>
      );
    case "star":
      return (
        <svg {...common}>
          <polygon
            points="32,10 38.5,24 54,26 42.5,36.5 45.5,52 32,44.5 18.5,52 21.5,36.5 10,26 25.5,24"
            fill="#E6A817"
            stroke="#8E5B08"
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          <circle cx="27.5" cy="32" r="2.2" fill="#3B2012" />
          <circle cx="36.5" cy="32" r="2.2" fill="#3B2012" />
          <path d="M29 37.5 Q32 40.5 35 37.5" stroke="#3B2012" strokeWidth="2" fill="none" strokeLinecap="round" />
        </svg>
      );
    case "dolphin":
      return (
        <svg {...common}>
          <path
            d="M15 42 Q18 18 39 18 Q50 18 52 29 Q54 36 45 41 Q39 44 33 41 Q25 46 18 49 Q22 44 15 42 Z"
            fill="#146B5E"
            stroke="#0E4E44"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path d="M26 39 Q36 33 47 36 Q42 42 33 40 Z" fill="#FAF6EE" />
          <circle cx="42" cy="27" r="2.5" fill="#FFFDF9" />
          <circle cx="42.5" cy="27" r="1.4" fill="#1F242B" />
        </svg>
      );
    case "owl":
      return (
        <svg {...common}>
          <ellipse cx="32" cy="36" rx="18" ry="17" fill="#8E4E28" stroke="#4D2612" strokeWidth="2.2" />
          <polygon points="18,22 24,14 27,23" fill="#8E4E28" stroke="#4D2612" strokeWidth="2" strokeLinejoin="round" />
          <polygon points="46,22 40,14 37,23" fill="#8E4E28" stroke="#4D2612" strokeWidth="2" strokeLinejoin="round" />
          <ellipse cx="32" cy="43" rx="10" ry="8" fill="#FAF0DC" />
          <circle cx="25" cy="31" r="6.5" fill="#FFFDF9" stroke="#4D2612" strokeWidth="2" />
          <circle cx="39" cy="31" r="6.5" fill="#FFFDF9" stroke="#4D2612" strokeWidth="2" />
          <circle cx="25" cy="31" r="3" fill="#1F242B" />
          <circle cx="39" cy="31" r="3" fill="#1F242B" />
          <polygon points="32,34 28.5,39 35.5,39" fill="#E6A817" stroke="#8E5B08" strokeWidth="1.5" strokeLinejoin="round" />
        </svg>
      );
  }
}

/**
 * Unified Rafiq-world child avatar badge.
 * Preserves stored DB values (including "🦁") while rendering them in the
 * same warm illustrated retro palette and frame as Rafiq & Rafiqa.
 */
export function ChildAvatarBadge({
  avatar,
  size = "sm",
  label,
  className = "",
}: {
  avatar: string | null | undefined;
  size?: ChildAvatarSize;
  label?: string;
  className?: string;
}) {
  const { studentTheme } = useApp();
  const raw = (avatar || "").trim();
  const known = isKnownChildAvatar(raw);
  const spec = resolveChildAvatar(raw);
  const sizeCls = SIZE_MAP[size];
  const isRafiqBadge = spec.kind === "rafiq" || spec.kind === "rafiqa";
  const useThemedRafiq = isRafiqBadge && (studentTheme === "cartoon" || studentTheme === "anime");

  const badgeColors = useThemedRafiq
    ? studentTheme === "cartoon"
      ? spec.kind === "rafiqa"
        ? { bg: "#FFE4EC", ring: "#D92B4B" }
        : { bg: "#DFF2FF", ring: "#0274BD" }
      : spec.kind === "rafiqa"
        ? { bg: "#FCE7F3", ring: "#D93678" }
        : { bg: "#EFEAFF", ring: "#6240D9" }
    : { bg: spec.bg, ring: spec.ring };

  const faceSrc =
    spec.kind === "rafiq"
      ? typeof rafiqFace === "string"
        ? rafiqFace
        : rafiqFace.src
      : spec.kind === "rafiqa"
        ? typeof rafiqaFace === "string"
          ? rafiqaFace
          : rafiqaFace.src
        : null;

  return (
    <span
      role={label ? "img" : undefined}
      aria-label={label || undefined}
      aria-hidden={label ? undefined : true}
      data-avatar-kind={known ? spec.kind : "custom"}
      data-avatar-theme={studentTheme}
      data-avatar-art={useThemedRafiq ? studentTheme : isRafiqBadge ? "retro" : spec.kind}
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border-[1.5px] select-none ${sizeCls} ${className}`.trim()}
      style={{
        backgroundColor: badgeColors.bg,
        borderColor: badgeColors.ring,
      }}
    >
      {useThemedRafiq ? (
        <ThemedRafiqArt
          theme={studentTheme}
          character={spec.kind === "rafiqa" ? "girl" : "boy"}
          mood="happy"
          headOnly
          className="h-full w-full block"
        />
      ) : faceSrc ? (
        <img
          src={faceSrc}
          alt=""
          draggable={false}
          className="h-full w-full object-cover"
        />
      ) : known ? (
        <AvatarSvg kind={spec.kind as Exclude<ChildAvatarKind, "rafiq" | "rafiqa">} />
      ) : (
        <span className="leading-none text-[0.68em]">{raw || "★"}</span>
      )}
    </span>
  );
}
