"use client";

import React, { useState } from "react";
import { BookOpen } from "lucide-react";
import rafiqBrandFace from "../../assets/rafiq-brand-face.webp";
import { useApp } from "./AppProvider";
import { ThemedRafiqArt } from "./learn/ThemedRafiqArt";

export type BrandMarkSize = "sm" | "md" | "lg";

const SIZE_CLASSES: Record<BrandMarkSize, { box: string; shadow: { retro: string; cartoon: string; anime: string }; ring: string; icon: string }> = {
  // Fixed px for AppShell header so kids-mode root font scaling never inflates the top bar.
  sm: {
    box: "w-[40px] h-[40px] rounded-[14px] p-[3px]",
    shadow: {
      retro: "shadow-[0_3px_0_0_#8E3414]",
      cartoon: "shadow-[0_3px_0_0_#1E325C]",
      anime: "shadow-[0_3px_0_0_#4126A3]",
    },
    ring: "ring-[1.5px] ring-[#146B5E]",
    icon: "w-[20px] h-[20px]",
  },
  md: {
    box: "w-12 h-12 rounded-2xl p-1",
    shadow: {
      retro: "shadow-[0_4px_0_0_#8E3414]",
      cartoon: "shadow-[0_4px_0_0_#1E325C]",
      anime: "shadow-[0_4px_0_0_#4126A3]",
    },
    ring: "ring-2 ring-[#146B5E]",
    icon: "w-6 h-6",
  },
  lg: {
    box: "w-16 h-16 rounded-3xl p-1.5",
    shadow: {
      retro: "shadow-[0_5px_0_0_#8E3414]",
      cartoon: "shadow-[0_5px_0_0_#1E325C]",
      anime: "shadow-[0_5px_0_0_#4126A3]",
    },
    ring: "ring-2 ring-[#146B5E]",
    icon: "w-8 h-8",
  },
};

/**
 * Single brand mark across headers, login, and public pages:
 * Rafiq's smiling face cropped from the existing character artwork inside
 * a warm terracotta + cream tactile retro medallion, with a clean fallback.
 */
export function RafiqBrandMark({
  size = "sm",
  alt = "شعار رفيق المذاكرة",
  className = "",
  decorative = false,
}: {
  size?: BrandMarkSize;
  alt?: string;
  className?: string;
  /** When inside a labeled link/heading, pass decorative=true so screen readers don't repeat the brand name. */
  decorative?: boolean;
}) {
  const { studentTheme, character } = useApp();
  const [imgError, setImgError] = useState(false);
  const s = SIZE_CLASSES[size];
  const src = typeof rafiqBrandFace === "string" ? rafiqBrandFace : rafiqBrandFace?.src;
  const isThemed = studentTheme === "cartoon" || studentTheme === "anime";
  const tileStyle =
    studentTheme === "cartoon"
      ? `bg-[#0274BD] ${s.shadow.cartoon}`
      : studentTheme === "anime"
        ? `bg-[#6240D9] ${s.shadow.anime}`
        : `bg-[#C44A20] ${s.shadow.retro}`;
  const innerRing =
    studentTheme === "cartoon"
      ? "bg-[#DFF2FF] ring-[1.5px] ring-[#1E325C]"
      : studentTheme === "anime"
        ? "bg-[#F5F3FF] ring-[1.5px] ring-[#38BDF8]"
        : `bg-[#FAF6EE] ${s.ring}`;

  return (
    <span
      data-testid="rafiq-brand-mark"
      data-brand-theme={studentTheme}
      className={`inline-flex shrink-0 items-center justify-center text-[#FFFDF9] select-none ${s.box} ${tileStyle} ${className}`.trim()}
    >
      {isThemed ? (
        <span
          className={`block h-full w-full overflow-hidden rounded-full ${innerRing}`}
          role={decorative ? undefined : "img"}
          aria-label={decorative ? undefined : alt}
          aria-hidden={decorative || undefined}
        >
          <ThemedRafiqArt
            theme={studentTheme}
            character={character}
            mood="happy"
            headOnly
            className="h-full w-full block"
          />
        </span>
      ) : !imgError && src ? (
        <span className={`block h-full w-full overflow-hidden rounded-full ${innerRing}`}>
          <img
            src={src}
            alt={decorative ? "" : alt}
            aria-hidden={decorative || undefined}
            draggable={false}
            onError={() => setImgError(true)}
            className="h-full w-full object-cover"
          />
        </span>
      ) : (
        <BookOpen className={s.icon} aria-hidden="true" />
      )}
    </span>
  );
}
