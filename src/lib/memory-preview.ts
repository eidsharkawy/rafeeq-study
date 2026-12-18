"use client";

import { useEffect, useRef, useState } from "react";

/** Seconds every memory game keeps its cards face-up before the test starts. */
export const MEMORY_PREVIEW_SECONDS = 10;

/**
 * Memory-game preview phase: cards start face-up for
 * MEMORY_PREVIEW_SECONDS with a visible countdown, then flip face-down
 * and play begins. `previewKey` restarts the preview (new round / retry).
 * A "start now" skip ends the preview early for impatient heroes.
 */
export function useMemoryPreview(previewKey: string | number) {
  const [secondsLeft, setSecondsLeft] = useState(MEMORY_PREVIEW_SECONDS);
  const [previewing, setPreviewing] = useState(true);
  const keyRef = useRef(previewKey);

  // A new previewKey restarts the preview: reset during render (prev-prop
  // pattern) instead of synchronously inside the effect below.
  const [prevKey, setPrevKey] = useState(previewKey);
  if (prevKey !== previewKey) {
    setPrevKey(previewKey);
    setSecondsLeft(MEMORY_PREVIEW_SECONDS);
    setPreviewing(true);
  }

  useEffect(() => {
    keyRef.current = previewKey;
    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      if (keyRef.current !== previewKey) return;
      const left = MEMORY_PREVIEW_SECONDS - Math.floor((Date.now() - startedAt) / 1000);
      if (left <= 0) {
        window.clearInterval(timer);
        setSecondsLeft(0);
        setPreviewing(false);
      } else {
        setSecondsLeft(left);
      }
    }, 200);
    return () => window.clearInterval(timer);
  }, [previewKey]);

  const skipPreview = () => {
    setSecondsLeft(0);
    setPreviewing(false);
  };

  return { previewing, secondsLeft, skipPreview };
}
