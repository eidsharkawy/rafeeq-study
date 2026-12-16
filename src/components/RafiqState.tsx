"use client";

import React from "react";
import Link from "next/link";
import { RefreshCw } from "lucide-react";
import { RafiqFace } from "./learn/RafiqFace";
import type { RafiqMood } from "@/lib/rafiq-companion-core";

/**
 * Unified empty / error / success / loading states (design system):
 * Rafiq himself delivers the message, encouraging in every variant —
 * never a bare grey box. One component so every screen speaks the
 * same language; pass `action` for the one clear next step.
 */
export type RafiqStateKind = "empty" | "error" | "success" | "loading";

const MOODS: Record<RafiqStateKind, RafiqMood> = {
  empty: "thinking",
  error: "sad",
  success: "happy",
  loading: "thinking",
};

const DEFAULTS: Record<RafiqStateKind, { title: string; body: string }> = {
  empty: { title: "مفيش حاجة هنا لسه", body: "بس متقلقش، أول ما تبدأ هتلاقي كل حاجة بتظهر هنا." },
  error: { title: "حصلت لخبطة صغيرة", body: "معرفناش نحمّل الجزء ده دلوقتي. جرّب تاني، أنا معاك." },
  success: { title: "برافو عليك! 🎉", body: "خلصت بنجاح. كمّل كده يا بطل!" },
  loading: { title: "لحظة واحدة...", body: "بجهّز لك كل حاجة." },
};

export function RafiqState({
  kind = "empty",
  title,
  body,
  action,
  className = "",
  compact = false,
}: {
  kind?: RafiqStateKind;
  title?: string;
  body?: string;
  action?: { label: string; href?: string; onClick?: () => void };
  className?: string;
  compact?: boolean;
}) {
  const d = DEFAULTS[kind];
  const pose =
    kind === "success"
      ? "celebrate"
      : kind === "error"
        ? "encourage"
        : kind === "empty" && action
          ? "point"
          : "idle";
  return (
    <section
      role={kind === "error" ? "alert" : "status"}
      data-testid={`rafiq-state-${kind}`}
      className={`ds-card ds-state ${compact ? "ds-state-compact" : ""} ${className}`}
    >
      <RafiqFace
        mood={MOODS[kind]}
        feedback={false}
        pose={pose}
        className={compact ? "w-14 shrink-0" : "w-20 shrink-0 sm:w-24"}
      />
      <div className="min-w-0 flex-1">
        <h2 className="ds-title">{title || d.title}</h2>
        <p className="ds-body ds-muted mt-1">{body || d.body}</p>
        {action &&
          (action.href ? (
            <Link href={action.href} className="ds-btn ds-btn-primary mt-3">
              {action.label}
            </Link>
          ) : (
            <button type="button" onClick={action.onClick} className="ds-btn ds-btn-primary mt-3 cursor-pointer">
              {kind === "error" && <RefreshCw className="w-4 h-4" aria-hidden="true" />}
              {action.label}
            </button>
          ))}
      </div>
    </section>
  );
}
