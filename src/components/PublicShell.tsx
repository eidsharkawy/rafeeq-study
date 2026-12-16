"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, Moon, Sun } from "lucide-react";
import { useApp } from "./AppProvider";
import { RafiqBrandMark } from "./RafiqBrandMark";

/**
 * Shared warm retro shell for public pages (student login, parent login,
 * privacy policy, terms of use, delete-account).
 * Gives every public page:
 *  - consistent warm header with Rafiq's brand mark and visible title on mobile,
 *  - at most ONE clear back/switch link (never double back buttons),
 *  - a dark-mode toggle alongside automatic prefers-color-scheme support,
 *  - subtle paper texture + soft decorative retro arches (zero horizontal overflow).
 */
export function PublicShell({
  children,
  backHref,
  backLabel,
  maxWidth = "wide",
  onBrandPointerDown,
  onBrandPointerUp,
}: {
  children: React.ReactNode;
  backHref?: string;
  backLabel?: string;
  /** "wide" for split login hero (max-w-5xl), "reading" for legal docs (max-w-3xl). */
  maxWidth?: "wide" | "reading";
  onBrandPointerDown?: () => void;
  onBrandPointerUp?: () => void;
}) {
  const { theme, toggleTheme } = useApp();
  const containerClass = maxWidth === "reading" ? "max-w-3xl" : "max-w-5xl";

  return (
    <div className="retro-paper-bg relative min-h-dvh flex flex-col overflow-x-clip">
      {/* Decorative soft retro arches in palette — purely ambient, never steals focus or scrolls */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden select-none"
      >
        <svg
          className="absolute -top-24 -end-20 w-[340px] h-[340px] sm:w-[460px] sm:h-[460px] opacity-[0.14]"
          viewBox="0 0 400 400"
          fill="none"
        >
          <path
            d="M40 400V200C40 111.634 111.634 40 200 40C288.366 40 360 111.634 360 200V400"
            stroke="#C44A20"
            strokeWidth="28"
            strokeLinecap="round"
          />
          <path
            d="M100 400V210C100 154.772 144.772 110 200 110C255.228 110 300 154.772 300 210V400"
            stroke="#E6A817"
            strokeWidth="16"
            strokeLinecap="round"
            strokeDasharray="10 14"
          />
        </svg>
        <svg
          className="absolute -bottom-28 -start-24 w-[320px] h-[320px] sm:w-[440px] sm:h-[440px] opacity-[0.13]"
          viewBox="0 0 400 400"
          fill="none"
        >
          <circle cx="200" cy="200" r="155" stroke="#146B5E" strokeWidth="26" />
          <circle cx="200" cy="200" r="102" fill="#146B5E" fillOpacity="0.28" />
        </svg>
      </div>

      {/* Unified Public Top Header */}
      <header className="sticky top-0 z-30 backdrop-blur-md bg-[#FAF6EE]/92 border-b border-[#E4D9C8]">
        <div
          className={`${containerClass} mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3`}
        >
          <Link
            href="/"
            className="flex items-center gap-2.5 min-h-[44px] group shrink-0"
            onPointerDown={onBrandPointerDown}
            onPointerUp={onBrandPointerUp}
            onPointerLeave={onBrandPointerUp}
          >
            <RafiqBrandMark
              size="sm"
              decorative
              className="group-hover:scale-105 transition-transform"
            />
            <div className="leading-tight">
              <span className="block font-extrabold text-base sm:text-lg text-[#1F242B] tracking-tight">
                رفيق المذاكرة
              </span>
              <span className="hidden sm:block text-[11px] font-semibold text-[#5C6370]">
                رفيقك في المذاكرة اليومية
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-2 shrink-0">
            {backHref && backLabel && (
              <Link
                href={backHref}
                className="tactile-btn tactile-btn-soft inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl text-xs sm:text-sm font-extrabold whitespace-nowrap"
              >
                <ArrowRight className="w-4 h-4 text-[#C44A20] shrink-0" aria-hidden="true" />
                <span>{backLabel}</span>
              </Link>
            )}
            <button
              type="button"
              onClick={toggleTheme}
              title={theme === "dark" ? "الوضع النهاري" : "الوضع الليلي"}
              aria-pressed={theme === "dark"}
              aria-label={theme === "dark" ? "تفعيل الوضع النهاري" : "تفعيل الوضع الليلي"}
              data-testid="public-theme-toggle"
              className={`w-11 h-11 shrink-0 rounded-xl border flex items-center justify-center transition-colors cursor-pointer ${
                theme === "dark"
                  ? "bg-[#146B5E]/15 border-[#146B5E]/40 text-[#146B5E]"
                  : "bg-[#FFFDF9] border-[#E4D9C8] text-[#5C6370] hover:text-[#1F242B]"
              }`}
            >
              {theme === "dark" ? (
                <Sun className="w-[18px] h-[18px]" aria-hidden="true" />
              ) : (
                <Moon className="w-[18px] h-[18px]" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </header>

      <main
        className={`relative z-10 flex-1 w-full ${containerClass} mx-auto px-4 sm:px-6 py-5 sm:py-8 md:py-10 flex flex-col justify-center`}
      >
        {children}
      </main>
    </div>
  );
}
