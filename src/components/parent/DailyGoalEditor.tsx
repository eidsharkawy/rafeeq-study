"use client";

import React, { useEffect, useState } from "react";
import { Target } from "lucide-react";

const PRESETS = [20, 40, 60, 100];

/** Parent control for a child's daily XP goal. */
export function DailyGoalEditor({ childId }: { childId: string }) {
  const [goal, setGoal] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    fetch(`/api/gamification?childId=${encodeURIComponent(childId)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => setGoal(json?.summary?.dailyGoal ?? null))
      .catch(() => {});
  }, [childId]);

  const save = async (value: number) => {
    setSaving(true);
    setMsg("");
    try {
      const res = await fetch("/api/gamification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "goal", childId, dailyGoal: value }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "تعذر الحفظ");
      setGoal(json.dailyGoal);
      setMsg("تم الحفظ ✓");
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "تعذر الحفظ");
    } finally {
      setSaving(false);
    }
  };

  if (goal === null) return null;

  return (
    <div className="tactile-card rounded-2xl p-4 flex flex-wrap items-center gap-3">
      <span className="text-sm font-extrabold text-[#1F242B] flex items-center gap-1.5">
        <Target className="w-4 h-4 text-[#146B5E]" /> الهدف اليومي (نقاط XP):
      </span>
      <div className="flex flex-wrap gap-2">
        {PRESETS.map((p) => (
          <button
            key={p}
            type="button"
            disabled={saving}
            onClick={() => save(p)}
            className={`tactile-btn px-3.5 py-1.5 rounded-xl text-sm font-bold ${
              goal === p ? "tactile-btn-teal" : "tactile-btn-soft"
            }`}
          >
            {p}
          </button>
        ))}
      </div>
      <span className="text-xs text-[#5C6370]">
        الكلمة الصح = ٢ نقطة (الإملاء والنطق ٣)، وكل تدريب كامل = ١٠ نقاط.
      </span>
      {msg && <span className="text-xs font-bold text-[#146B5E]">{msg}</span>}
    </div>
  );
}
