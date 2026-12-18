"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Check, FlaskConical, Hand, RotateCcw, Sparkles } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { playFeedbackSound } from "@/lib/tts";

export interface DragState {
  id: string;
  label: string;
  icon: string;
  color: string;
  x: number;
  y: number;
  startX: number;
  startY: number;
  overZoneId: string | null;
}

export function useLabSounds() {
  const { soundMuted } = useApp();
  return useCallback(
    (type: "tap" | "correct" | "wrong" | "complete") => {
      playFeedbackSound(type, !soundMuted);
    },
    [soundMuted]
  );
}

export function useLabDrag(opts: {
  onDrop: (itemId: string, zoneId: string) => void;
  onTap?: (itemId: string) => void;
}) {
  const play = useLabSounds();
  const [drag, setDrag] = useState<DragState | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const zonesRef = useRef<Map<string, HTMLElement>>(new Map());
  const callbacksRef = useRef(opts);
  useEffect(() => {
    callbacksRef.current = opts;
  }, [opts]);

  const registerZone = useCallback((zoneId: string, el: HTMLElement | null) => {
    if (el) zonesRef.current.set(zoneId, el);
    else zonesRef.current.delete(zoneId);
  }, []);

  const hitTestZone = useCallback((clientX: number, clientY: number): string | null => {
    const pad = 14;
    let bestId: string | null = null;
    let bestDist = Number.POSITIVE_INFINITY;
    zonesRef.current.forEach((el, id) => {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      if (
        clientX >= rect.left - pad &&
        clientX <= rect.right + pad &&
        clientY >= rect.top - pad &&
        clientY <= rect.bottom + pad
      ) {
        const cx = (rect.left + rect.right) / 2;
        const cy = (rect.top + rect.bottom) / 2;
        const dist = Math.hypot(clientX - cx, clientY - cy);
        if (dist < bestDist) {
          bestDist = dist;
          bestId = id;
        }
      }
    });
    return bestId;
  }, []);

  useEffect(() => {
    const handleMove = (e: PointerEvent) => {
      const cur = dragRef.current;
      if (!cur) return;
      const overZoneId = hitTestZone(e.clientX, e.clientY);
      const next: DragState = {
        ...cur,
        x: e.clientX,
        y: e.clientY,
        overZoneId,
      };
      dragRef.current = next;
      setDrag(next);
    };

    const handleUp = (e: PointerEvent) => {
      const cur = dragRef.current;
      if (!cur) return;
      dragRef.current = null;
      setDrag(null);

      const moved = Math.hypot(e.clientX - cur.startX, e.clientY - cur.startY);
      const zoneId = hitTestZone(e.clientX, e.clientY);
      if (zoneId) {
        play("correct");
        callbacksRef.current.onDrop(cur.id, zoneId);
      } else if (moved < 9 && callbacksRef.current.onTap) {
        play("tap");
        callbacksRef.current.onTap(cur.id);
      }
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
    };
  }, [hitTestZone, play]);

  const startDrag = useCallback(
    (
      e: React.PointerEvent,
      item: { id: string; label: string; icon: string; color?: string }
    ) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      e.preventDefault();
      play("tap");
      const overZoneId = hitTestZone(e.clientX, e.clientY);
      const next: DragState = {
        id: item.id,
        label: item.label,
        icon: item.icon,
        color: item.color || "#2457A7",
        x: e.clientX,
        y: e.clientY,
        startX: e.clientX,
        startY: e.clientY,
        overZoneId,
      };
      dragRef.current = next;
      setDrag(next);
    },
    [hitTestZone, play]
  );

  return { drag, registerZone, startDrag };
}

export function LabDragGhost({ drag }: { drag: DragState | null }) {
  if (!drag) return null;
  return (
    <div
      aria-hidden="true"
      className="fixed left-0 top-0 z-50 pointer-events-none select-none flex items-center gap-2 px-3.5 py-2 rounded-2xl border-2 shadow-xl bg-[#FFFDF9]"
      style={{
        borderColor: drag.color,
        transform: `translate3d(${drag.x - 52}px, ${drag.y - 28}px, 0) scale(1.06)`,
      }}
    >
      <span className="text-xl leading-none">{drag.icon}</span>
      <span className="text-xs font-extrabold text-[#1F242B] whitespace-nowrap">{drag.label}</span>
    </div>
  );
}

export function LabWorkbenchShell({
  title,
  subtitle,
  instruction,
  progressBadge,
  onReset,
  children,
}: {
  title: string;
  subtitle?: string;
  instruction: string;
  progressBadge?: string;
  onReset: () => void;
  children: React.ReactNode;
}) {
  return (
    <section
      className="tactile-card rounded-3xl p-4 sm:p-6 space-y-4 border-2 border-[#146B5E]/25 bg-[#FFFDF9]"
      data-testid="science-lab-workbench"
      dir="rtl"
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-10 h-10 rounded-2xl bg-[#146B5E]/12 text-[#146B5E] flex items-center justify-center shrink-0">
            <FlaskConical className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-extrabold text-base sm:text-lg text-[#1F242B]">{title}</h2>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#2457A7]/10 text-[#2457A7] text-[11px] font-extrabold">
                <Hand className="w-3 h-3" />
                <span>اسحب وجرّب بنفسك</span>
              </span>
            </div>
            {subtitle && <p className="text-xs font-bold text-[#5C6370]">{subtitle}</p>}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {progressBadge && (
            <span className="px-3 py-1.5 rounded-xl bg-[#146B5E]/10 border border-[#146B5E]/25 text-xs font-extrabold text-[#146B5E]">
              {progressBadge}
            </span>
          )}
          <button
            type="button"
            onClick={onReset}
            className="tactile-btn tactile-btn-soft min-h-[38px] px-3 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>إعادة التجربة</span>
          </button>
        </div>
      </div>

      <div className="px-3.5 py-2.5 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] text-xs sm:text-sm font-bold text-[#1F242B] flex items-center gap-2">
        <Sparkles className="w-4 h-4 text-[#C44A20] shrink-0" />
        <span>{instruction}</span>
      </div>

      <div
        className="rounded-3xl border-2 border-[#E4D9C8] p-3.5 sm:p-5 space-y-4 relative overflow-hidden"
        style={{
          backgroundColor: "#FAF6EE",
          backgroundImage:
            "radial-gradient(rgba(36,87,167,0.08) 1px, transparent 1px)",
          backgroundSize: "18px 18px",
        }}
      >
        {children}
      </div>
    </section>
  );
}

export function LabShelfItem({
  id,
  label,
  icon,
  color = "#2457A7",
  used = false,
  disabled = false,
  onStartDrag,
}: {
  id: string;
  label: string;
  icon: string;
  color?: string;
  used?: boolean;
  disabled?: boolean;
  onStartDrag: (
    e: React.PointerEvent,
    item: { id: string; label: string; icon: string; color?: string }
  ) => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onPointerDown={(e) => {
        if (disabled) return;
        onStartDrag(e, { id, label, icon, color });
      }}
      data-testid={`lab-shelf-${id}`}
      className={`touch-none select-none min-h-[48px] px-3.5 py-2 rounded-2xl border-2 text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 transition-transform ${
        disabled
          ? "opacity-45 cursor-not-allowed bg-[#F2EADB] border-[#E4D9C8] text-[#5C6370]"
          : used
            ? "bg-[#146B5E]/10 border-[#146B5E]/40 text-[#146B5E] cursor-grab active:cursor-grabbing hover:-translate-y-0.5"
            : "bg-[#FFFDF9] border-[#E4D9C8] text-[#1F242B] shadow-sm cursor-grab active:cursor-grabbing hover:border-[#2457A7] hover:-translate-y-0.5"
      }`}
    >
      <span className="text-lg leading-none" aria-hidden="true">
        {icon}
      </span>
      <span>{label}</span>
      {used && <Check className="w-3.5 h-3.5 shrink-0" />}
    </button>
  );
}

export function LabDropZone({
  zoneId,
  active,
  isOver,
  label,
  hint,
  registerZone,
  className = "",
  children,
}: {
  zoneId: string;
  active: boolean;
  isOver: boolean;
  label?: string;
  hint?: string;
  registerZone: (zoneId: string, el: HTMLElement | null) => void;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      ref={(el) => registerZone(zoneId, el)}
      data-testid={`lab-drop-${zoneId}`}
      className={`rounded-2xl border-2 transition-all p-3 ${
        isOver
          ? "border-[#146B5E] bg-[#146B5E]/10 ring-4 ring-[#146B5E]/20 scale-[1.01]"
          : active
            ? "border-dashed border-[#2457A7] bg-[#2457A7]/5"
            : "border-[#E4D9C8] bg-[#FFFDF9]"
      } ${className}`}
    >
      {children}
      {(label || (active && hint)) && (
        <div className="mt-2 text-center">
          {label && <div className="text-xs font-extrabold text-[#1F242B]">{label}</div>}
          {active && hint && (
            <div className="text-[11px] font-bold text-[#2457A7]">{hint}</div>
          )}
        </div>
      )}
    </div>
  );
}

export function LabObservationBanner({
  tone = "info",
  text,
}: {
  tone?: "info" | "success" | "warn";
  text: string;
}) {
  const styles =
    tone === "success"
      ? "bg-[#146B5E]/12 border-[#146B5E]/30 text-[#146B5E]"
      : tone === "warn"
        ? "bg-[#C44A20]/10 border-[#C44A20]/30 text-[#C44A20]"
        : "bg-[#2457A7]/10 border-[#2457A7]/25 text-[#2457A7]";
  return (
    <div
      className={`rounded-2xl border px-3.5 py-2.5 text-xs sm:text-sm font-extrabold leading-relaxed ${styles}`}
      data-testid="lab-observation"
    >
      {text}
    </div>
  );
}
