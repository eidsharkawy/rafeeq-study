"use client";

import React from "react";
import { RefreshCw, TriangleAlert } from "lucide-react";

/** Friendly "try again" card shown instead of silently hiding a section when loading fails. */
export function RetryCard({
  title,
  onRetry,
  className = "mb-7",
}: {
  title: string;
  onRetry: () => void;
  className?: string;
}) {
  return (
    <section
      role="alert"
      className={`${className} tactile-card rounded-3xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-3`}
    >
      <div className="flex items-start gap-3">
        <span className="w-11 h-11 rounded-2xl bg-[#C44A20]/12 text-[#C44A20] flex items-center justify-center shrink-0">
          <TriangleAlert className="w-5 h-5" aria-hidden="true" />
        </span>
        <div>
        <h2 className="text-base sm:text-lg font-extrabold text-[#1F242B]">{title}</h2>
        <p className="text-xs sm:text-sm text-[#5C6370]">
          معرفناش نحمّل الجزء ده دلوقتي. جرّب تاني.
        </p>
        </div>
      </div>
      <button
        type="button"
        onClick={onRetry}
        className="tactile-btn tactile-btn-primary min-h-[44px] px-5 py-2.5 rounded-2xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
      >
        <RefreshCw className="w-4 h-4" />
        <span>حاول تاني</span>
      </button>
    </section>
  );
}

/** Placeholder with the same footprint while a card loads (avoids layout jumps). */
export function CardSkeleton({ className = "mb-7", height = "h-28" }: { className?: string; height?: string }) {
  return <div aria-hidden="true" className={`${className} ${height} rounded-3xl bg-[#F2EADB] animate-pulse`} />;
}
