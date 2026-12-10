"use client";

import React from "react";
import { RafiqState } from "./RafiqState";

/**
 * Friendly "try again" card shown instead of silently hiding a section
 * when loading fails — now the unified RafiqState error variant, so
 * every failure in the app looks and sounds the same.
 */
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
    <RafiqState
      kind="error"
      title={title}
      body="معرفناش نحمّل الجزء ده دلوقتي. جرّب تاني، أنا معاك."
      action={{ label: "حاول تاني", onClick: onRetry }}
      className={className}
      compact
    />
  );
}

/** Placeholder with the same footprint while a card loads (avoids layout jumps). */
export function CardSkeleton({ className = "mb-7", height = "h-28" }: { className?: string; height?: string }) {
  return <div aria-hidden="true" className={`${className} ${height} rounded-3xl bg-[#F2EADB] animate-pulse`} />;
}
