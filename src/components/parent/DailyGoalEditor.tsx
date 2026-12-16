"use client";

import React, { useEffect, useState } from "react";
import { Target } from "lucide-react";

const XP_PRESETS = [20, 40, 60, 100];
const QUESTION_PRESETS = [10, 20, 30, 50];
type GoalType = "xp" | "questions";

/** Parent control for a child's daily goal: XP points or a number of finished questions. */
export function DailyGoalEditor({ childId }: { childId: string }) {
  const [type, setType] = useState<GoalType>("xp");
  const [xpGoal, setXpGoal] = useState<number | null>(null);
  const [questionsGoal, setQuestionsGoal] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    fetch(`/api/gamification?childId=${encodeURIComponent(childId)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!json?.summary) return;
        setType(json.summary.dailyGoalType === "questions" ? "questions" : "xp");
        setXpGoal(json.summary.dailyGoal ?? null);
        setQuestionsGoal(json.summary.dailyGoalQuestions ?? null);
      })
      .catch(() => {});
  }, [childId]);

  const save = async (nextType: GoalType, value: number) => {
    setSaving(true);
    setMsg("");
    try {
      const res = await fetch("/api/gamification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "goal", childId, dailyGoal: value, goalType: nextType }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "تعذر الحفظ");
      setType(json.goalType === "questions" ? "questions" : "xp");
      setXpGoal(json.dailyGoalXp ?? xpGoal);
      setQuestionsGoal(json.dailyGoalQuestions ?? questionsGoal);
      setMsg("تم الحفظ ✓");
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "تعذر الحفظ");
    } finally {
      setSaving(false);
    }
  };

  if (xpGoal === null) return null;
  const presets = type === "questions" ? QUESTION_PRESETS : XP_PRESETS;
  const current = type === "questions" ? questionsGoal : xpGoal;

  return (
    <div className="tactile-card rounded-2xl p-4 flex flex-wrap items-center gap-3" data-testid="daily-goal-editor">
      <span className="text-sm font-extrabold text-[#1F242B] flex items-center gap-1.5">
        <Target className="w-4 h-4 text-[#146B5E]" /> الهدف اليومي:
      </span>
      <div className="flex gap-2" role="group" aria-label="نوع الهدف اليومي">
        <button
          type="button"
          disabled={saving}
          aria-pressed={type === "xp"}
          onClick={() => save("xp", xpGoal)}
          className={`tactile-btn px-3.5 py-1.5 rounded-xl text-sm font-bold ${type === "xp" ? "tactile-btn-teal" : "tactile-btn-soft"}`}
        >
          نقاط XP
        </button>
        <button
          type="button"
          disabled={saving}
          aria-pressed={type === "questions"}
          onClick={() => save("questions", questionsGoal ?? 20)}
          className={`tactile-btn px-3.5 py-1.5 rounded-xl text-sm font-bold ${type === "questions" ? "tactile-btn-teal" : "tactile-btn-soft"}`}
        >
          عدد أسئلة
        </button>
      </div>
      <div className="flex flex-wrap gap-2">
        {presets.map((p) => (
          <button
            key={p}
            type="button"
            disabled={saving}
            onClick={() => save(type, p)}
            className={`tactile-btn px-3.5 py-1.5 rounded-xl text-sm font-bold ${
              current === p ? "tactile-btn-teal" : "tactile-btn-soft"
            }`}
          >
            {p}
          </button>
        ))}
      </div>
      <span className="text-xs text-[#5C6370]">
        {type === "questions"
          ? "بيتحسب من الأسئلة اللي الطفل بيجاوبها فعلًا النهارده، وهو نفسه هدف مسابقة العيلة اليومي."
          : `الكلمة الصح = ٢ نقطة (الإملاء والنطق ٣) بسقف لكل كلمة، وXP التدريب على قد الصح. هدف مسابقة العيلة اليومي = ${questionsGoal ?? 20} سؤال (عدّله من «عدد أسئلة»).`}
      </span>
      {msg && <span className="text-xs font-bold text-[#146B5E]">{msg}</span>}
    </div>
  );
}
