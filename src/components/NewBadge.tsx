"use client";

import React, { useEffect, useState } from "react";
import {
  FEATURE_SEEN_EVENT,
  readSeenFeatures,
  shouldShowNewBadge,
} from "@/lib/new-features";
import { useApp } from "./AppProvider";

/**
 * «جديد» pill, anti-clutter edition: only the five most recently
 * launched features (inside their two-week window) can wear it, and
 * opening the feature once retires it for that child. Everywhere else
 * it renders nothing, so the layout never crowds.
 */
export function NewBadge({ featureId, className = "" }: { featureId: string; className?: string }) {
  const { activeChild } = useApp();
  const childId = activeChild?.id;
  const [seen, setSeen] = useState<ReadonlySet<string>>(() => new Set());

  useEffect(() => {
    setSeen(readSeenFeatures(childId));
    const onSeen = () => setSeen(readSeenFeatures(childId));
    window.addEventListener(FEATURE_SEEN_EVENT, onSeen);
    return () => window.removeEventListener(FEATURE_SEEN_EVENT, onSeen);
  }, [childId]);

  if (!shouldShowNewBadge(featureId, { seen })) return null;
  return (
    <span
      data-testid={`new-badge-${featureId}`}
      aria-label="ميزة جديدة"
      className={`ds-badge-new ${className}`}
    >
      جديد
    </span>
  );
}
