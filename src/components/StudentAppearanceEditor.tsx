"use client";

import React, { useRef, useState } from "react";
import { Check, Shirt } from "lucide-react";
import { useApp } from "./AppProvider";
import { StudentAppearanceAvatar } from "./StudentAppearanceAvatar";
import {
  APPEARANCE_FIELD_LABELS_AR,
  APPEARANCE_OPTIONS,
  resolveAppearance,
  type AppearanceKey,
  type ChildAppearance,
  type ChildGender,
  type ResolvedAppearance,
} from "@/lib/child-profile-core";

const FIELDS: AppearanceKey[] = ["skinTone", "hairStyle", "hairColor", "eyes", "glasses", "outfit"];

/**
 * Phase 3 character editor in student settings: procedural options, live
 * preview, instant save per tap (PATCH /api/children/me). The same
 * appearance renders the player + sibling NPCs in the 3D courtyard, so a
 * change here shows in the game and at siblings on next entry.
 */
export function StudentAppearanceEditor({
  childId,
  gender,
  appearance,
}: {
  childId: string;
  gender: ChildGender | null;
  appearance: ChildAppearance | null | undefined;
}) {
  const { refreshState } = useApp();
  const [current, setCurrent] = useState<ResolvedAppearance>(() =>
    resolveAppearance(appearance, gender)
  );
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [error, setError] = useState("");
  const saveSeq = useRef(0);

  // Parent remounts with key={childId}, so state seeds per student and a
  // post-save refresh never clobbers the live preview.
  void childId;

  const pick = async (key: AppearanceKey, id: string) => {
    const next = { ...current, [key]: id };
    setCurrent(next);
    const seq = ++saveSeq.current;
    setStatus("saving");
    setError("");
    try {
      const res = await fetch("/api/children/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ appearance: next }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "تعذر حفظ شكلك");
      if (saveSeq.current === seq) {
        setStatus("saved");
        void refreshState();
      }
    } catch (err) {
      if (saveSeq.current === seq) {
        setStatus("error");
        setError(err instanceof Error ? err.message : "تعذر حفظ شكلك");
      }
    }
  };

  return (
    <div className="space-y-3" data-testid="student-appearance-editor">
      <div>
        <h3 className="text-base sm:text-lg font-extrabold text-[#1F242B] flex items-center gap-2">
          <Shirt className="w-5 h-5 text-[#146B5E]" aria-hidden="true" />
          <span>شخصيتي في الساحة</span>
        </h3>
        <p className="text-xs sm:text-sm font-bold text-[#5C6370] mt-0.5 leading-snug">
          اختار شكلك: بشرة وشعر وعيون ونظارة وزي. بيتحفظ على طول، وبيظهر في لعبة
          الساحة وعند إخواتك.
        </p>
      </div>

      <div className="flex flex-wrap items-start gap-4">
        <div className="rounded-3xl bg-[#FAF6EE] border border-[#E4D9C8] p-3 text-center">
          <StudentAppearanceAvatar appearance={current} gender={gender} size={132} label="معاينة شخصيتي" />
          <div className="mt-1 min-h-[20px] text-xs font-extrabold" role="status">
            {status === "saving" && <span className="text-[#5C6370]">بيتحفظ…</span>}
            {status === "saved" && (
              <span className="text-[#146B5E] inline-flex items-center gap-1">
                <Check className="w-3.5 h-3.5" aria-hidden="true" /> اتحفظ ✓
              </span>
            )}
            {status === "error" && (
              <span className="text-[#C93B3B]" role="alert">
                {error} — دوس على اختيار تاني للمحاولة
              </span>
            )}
          </div>
        </div>

        <div className="flex-1 min-w-[240px] space-y-3">
          {FIELDS.map((key) => (
            <div key={key}>
              <span className="block text-xs font-extrabold text-[#1F242B] mb-1.5">
                {APPEARANCE_FIELD_LABELS_AR[key]}
              </span>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label={APPEARANCE_FIELD_LABELS_AR[key]}>
                {APPEARANCE_OPTIONS[key].map((opt) => {
                  const selected = current[key] === opt.id;
                  const swatchOnly = key === "skinTone" || key === "hairColor" || key === "eyes";
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={selected}
                      aria-label={`${APPEARANCE_FIELD_LABELS_AR[key]}: ${opt.labelAr}`}
                      title={opt.labelAr}
                      data-testid={`appearance-${key}-${opt.id}`}
                      onClick={() => void pick(key, opt.id)}
                      className={`min-h-[44px] rounded-xl px-2.5 py-2 text-xs font-extrabold cursor-pointer inline-flex items-center gap-1.5 transition-all ${
                        selected
                          ? "bg-[#146B5E] text-[#FFFDF9] ring-2 ring-[#146B5E]/40"
                          : "bg-[#FFFDF9] text-[#1F242B] border border-[#E4D9C8] hover:border-[#146B5E]/60"
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className="inline-block w-5 h-5 rounded-full border border-black/15 shrink-0"
                        style={{
                          background:
                            key === "outfit" && opt.color2
                              ? `linear-gradient(135deg, ${opt.color} 55%, ${opt.color2} 55%)`
                              : opt.color,
                        }}
                      />
                      {!swatchOnly && <span>{opt.labelAr}</span>}
                      {swatchOnly && <span className="sr-only">{opt.labelAr}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
