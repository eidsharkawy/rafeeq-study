"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useApp } from "./AppProvider";
import { RafiqFace } from "./learn/RafiqFace";
import {
  TOUR_VERSION,
  shouldShowTour,
  tourSteps,
  tourStorageKey,
  type TourAudience,
} from "@/lib/guided-tour";

/**
 * Short guided tour: once per child on first use and once after a big
 * release (TOUR_VERSION). Skippable at any step, never repeats, never
 * interrupts login/exams/questions. Bottom sheet on mobile, card on
 * larger screens; Rafiq delivers every step.
 */
export function GuidedTour() {
  const pathname = usePathname();
  const { authLoaded, authenticated, studentAuthenticated, activeChild } = useApp();
  const [audience, setAudience] = useState<TourAudience | null>(null);
  const [step, setStep] = useState(0);

  const childId = activeChild?.id;

  useEffect(() => {
    if (!authLoaded || !activeChild) return;
    const aud: TourAudience = (pathname || "").startsWith("/parent") ? "parent" : "kid";
    if (aud === "parent" && !authenticated) return;
    if (aud === "kid" && !studentAuthenticated && !authenticated) return;
    let seen: string | null = null;
    try {
      seen = window.localStorage.getItem(tourStorageKey(childId, aud));
    } catch {
      return;
    }
    if (!shouldShowTour({ audience: aud, seenVersion: seen, pathname, ready: true })) return;
    // Small delay so the page settles first; question screens hide it via CSS too.
    const t = setTimeout(() => {
      setAudience(aud);
      setStep(0);
    }, 1200);
    return () => clearTimeout(t);
    // Only re-check on route/auth changes, not on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoaded, authenticated, studentAuthenticated, childId, pathname]);

  const finish = useCallback(() => {
    if (audience) {
      try {
        window.localStorage.setItem(tourStorageKey(childId, audience), TOUR_VERSION);
      } catch {
        // storage unavailable: tour may reappear next visit, still skippable
      }
    }
    setAudience(null);
  }, [audience, childId]);

  if (!audience) return null;
  const steps = tourSteps(audience);
  const current = steps[Math.min(step, steps.length - 1)];
  const last = step >= steps.length - 1;

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-label="جولة تعريفية"
      data-testid="guided-tour"
      className={`rafiq-guided-tour no-print fixed inset-x-3 z-50 sm:inset-x-auto sm:end-4 sm:bottom-5 sm:w-[380px] ${
        audience === "parent" ? "bottom-4" : "bottom-[calc(96px+env(safe-area-inset-bottom,0px))]"
      }`}
    >
      <div className="ds-card p-4 sm:p-5 shadow-2xl">
        <div className="flex items-start gap-3">
          <RafiqFace mood="happy" feedback={false} showChild={false} className="w-16 shrink-0" />
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <h2 className="ds-title">{current.title}</h2>
              <button
                type="button"
                onClick={finish}
                aria-label="تخطي الجولة"
                className="ds-icon-btn shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="ds-body ds-muted mt-1">{current.body}</p>
            {current.href && (
              <Link href={current.href} onClick={finish} className="ds-btn ds-btn-secondary mt-3">
                {current.hrefLabel || "روح لها"}
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              </Link>
            )}
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-1.5" aria-label={`خطوة ${step + 1} من ${steps.length}`}>
            {steps.map((s, i) => (
              <span
                key={s.id}
                className={`h-2 rounded-full transition-all ${i === step ? "w-6 bg-[#C44A20]" : "w-2 bg-[#E4D9C8]"}`}
              />
            ))}
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={finish} className="ds-btn ds-btn-ghost cursor-pointer">
              تخطي
            </button>
            {step > 0 && (
              <button
                type="button"
                onClick={() => setStep((v) => Math.max(0, v - 1))}
                className="ds-btn ds-btn-secondary cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
                اللي قبلها
              </button>
            )}
            <button
              type="button"
              onClick={() => (last ? finish() : setStep((v) => v + 1))}
              className="ds-btn ds-btn-primary cursor-pointer"
              data-testid="tour-next"
            >
              {last ? "يلا نبدأ 🎉" : "اللي بعدها"}
              {!last && <ChevronLeft className="w-4 h-4" aria-hidden="true" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
