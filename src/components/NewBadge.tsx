"use client";

import React, { useSyncExternalStore } from "react";
import {
  FEATURE_SEEN_EVENT,
  parseSeenFeatures,
  seenFeaturesStorageKey,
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

  // The seen set lives in localStorage: read it as an external store
  // (raw string snapshot, parsed during render) and re-read whenever a
  // feature is marked seen anywhere in the app.
  const rawSeen = useSyncExternalStore(
    (onChange) => {
      window.addEventListener(FEATURE_SEEN_EVENT, onChange);
      window.addEventListener("storage", onChange);
      return () => {
        window.removeEventListener(FEATURE_SEEN_EVENT, onChange);
        window.removeEventListener("storage", onChange);
      };
    },
    () => {
      try {
        return window.localStorage.getItem(seenFeaturesStorageKey(childId));
      } catch {
        return null;
      }
    },
    () => null
  );
  const seen = parseSeenFeatures(rawSeen);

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
