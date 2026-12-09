"use client";

import React from "react";
import { isFeatureNew } from "@/lib/new-features";

/**
 * Small «جديد» pill shown next to a feature's name for its first two
 * weeks (see src/lib/new-features.ts). Renders nothing once the window
 * passes or for unregistered features, so it never crowds the layout.
 */
export function NewBadge({ featureId, className = "" }: { featureId: string; className?: string }) {
  if (!isFeatureNew(featureId)) return null;
  return (
    <span
      data-testid={`new-badge-${featureId}`}
      aria-label="ميزة جديدة"
      className={`inline-flex shrink-0 items-center rounded-full bg-[#E05A2B] px-1.5 py-0.5 text-[10px] font-extrabold leading-none text-white ${className}`}
    >
      جديد
    </span>
  );
}
