"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { CalendarCheck, CheckCircle2, GraduationCap } from "lucide-react";
import type { FinalsDaySet } from "@/lib/finals-revision";
import { useApp } from "./AppProvider";

/**
 * «مراجعة الامتحانات»: today's short finals set for the signed-in child.
 * Renders nothing on Fridays, outside the plan, or when no plan is on for this child.
 */
/** Today's finals set for the signed-in child (null outside the plan). */
export function useFinalsSet(): FinalsDaySet | null {
  const { studentAuthenticated, authenticated, activeChild } = useApp();
  // Fetch state is tagged with the key it belongs to: whenever the key
  // changes (other child / signed out) the derived value falls back to
  // null during render instead of being cleared inside the effect.
  const fetchKey =
    studentAuthenticated && !authenticated ? `child:${activeChild?.id || ""}` : null;
  const [loaded, setLoaded] = useState<{ key: string; set: FinalsDaySet | null } | null>(null);

  useEffect(() => {
    if (fetchKey === null) return;
    let active = true;
    fetch("/api/finals-revision", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => active && setLoaded({ key: fetchKey, set: (j?.set as FinalsDaySet | null) ?? null }))
      .catch(() => active && setLoaded({ key: fetchKey, set: null }));
    return () => {
      active = false;
    };
  }, [fetchKey]);
  return loaded && loaded.key === fetchKey ? loaded.set : null;
}

export function FinalsRevisionCard() {
  const set = useFinalsSet();

  if (!set || set.items.length === 0) return null;
  const done = set.status === "done";
  return (
    <section className="mb-6" data-testid="finals-revision-card">
      <div className="tactile-card rounded-3xl p-4 flex items-center justify-between gap-3 border-2 border-[#2457A7]/20">
        <span className="flex items-center gap-2 font-extrabold text-[#1F242B]">
          <GraduationCap className="w-5 h-5 text-[#2457A7]" />
          مراجعة الامتحانات — {set.subjectName}
          <span className="text-xs font-bold text-[#5C6370]">
            {set.items.length} أسئلة قصيرة{set.focusUnits.length ? ` • ${set.focusUnits[0]}` : ""}
          </span>
        </span>
        {done ? (
          <span className="inline-flex items-center gap-1 text-sm font-bold text-[#146B5E]">
            <CheckCircle2 className="w-4 h-4" /> خلصت النهارده
          </span>
        ) : (
          <Link
            href="/finals-revision"
            className="inline-flex items-center gap-1.5 rounded-full bg-[#2457A7] text-white text-sm font-bold px-4 py-2"
          >
            <CalendarCheck className="w-4 h-4" /> ابدأ
          </Link>
        )}
      </div>
    </section>
  );
}
