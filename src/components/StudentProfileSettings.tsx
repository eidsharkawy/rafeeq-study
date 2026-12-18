"use client";

import React, { useState } from "react";
import { Check, UserRound } from "lucide-react";
import { useApp } from "./AppProvider";
import { ChildProfileFields } from "./ChildProfileFields";
import { StudentAppearanceEditor } from "./StudentAppearanceEditor";
import type { ChildGender } from "@/lib/child-profile-core";

/**
 * «بياناتي» inside student settings (/levels): gender + birth date (age is
 * computed), saved to the student's own profile. Gender re-derives
 * رفيق/رفيقة automatically; the manual character toggle below always wins
 * until gender itself changes again.
 */
export function StudentProfileSettings() {
  const { activeChild, character, setCharacter, refreshState } = useApp();
  const [gender, setGender] = useState<ChildGender | null>(null);
  const [birthDate, setBirthDate] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  // Follow the active child's saved profile: when it changes (another
  // child, or a server refresh), re-derive the form during render
  // (prev-prop pattern) instead of resetting it inside an effect.
  const profileKey = `${activeChild?.id || ""}|${activeChild?.gender ?? ""}|${activeChild?.birth_date || ""}`;
  const [prevProfileKey, setPrevProfileKey] = useState(profileKey);
  if (prevProfileKey !== profileKey) {
    setPrevProfileKey(profileKey);
    setGender(activeChild?.gender ?? null);
    setBirthDate(activeChild?.birth_date || "");
    setSaved(false);
  }

  if (!activeChild) return null;

  const dirty = gender !== (activeChild.gender ?? null) || birthDate !== (activeChild.birth_date || "");

  const save = async () => {
    setSaving(true);
    setError("");
    setSaved(false);
    try {
      const res = await fetch("/api/children/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gender, birth_date: birthDate || null }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "تعذر حفظ بياناتك");
      await refreshState();
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر حفظ بياناتك");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3" data-testid="student-profile-settings">
      <div>
        <h3 className="text-base sm:text-lg font-extrabold text-[#1F242B] flex items-center gap-2">
          <UserRound className="w-5 h-5 text-[#146B5E]" aria-hidden="true" />
          <span>بياناتي</span>
        </h3>
        <p className="text-xs sm:text-sm font-bold text-[#5C6370] mt-0.5 leading-snug">
          ولد ولا بنت وتاريخ ميلادك — العمر بيتحسب لوحده، ورفيق/رفيقة بيظهر على أساس
          اختيارك.
        </p>
      </div>

      <ChildProfileFields
        idPrefix="student"
        name={activeChild.name}
        gender={gender}
        birthDate={birthDate}
        onGenderChange={(g) => { setGender(g); setSaved(false); }}
        onBirthDateChange={(d) => { setBirthDate(d); setSaved(false); }}
      />

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={saving || !dirty}
          onClick={() => void save()}
          data-testid="student-profile-save"
          className="tactile-btn tactile-btn-teal min-h-[44px] px-5 py-2.5 rounded-2xl text-sm font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <Check className="w-4 h-4" aria-hidden="true" />
          <span>{saving ? "جاري الحفظ..." : "حفظ بياناتي"}</span>
        </button>
        {saved && !dirty && (
          <span className="text-xs font-extrabold text-[#146B5E]" role="status">
            اتحفظت ✓
          </span>
        )}
        {error && (
          <span className="text-xs font-extrabold text-[#C93B3B]" role="alert">
            {error}
          </span>
        )}
      </div>

      <StudentAppearanceEditor
        key={activeChild.id}
        childId={activeChild.id}
        gender={gender}
        appearance={activeChild.appearance}
      />

      <div>
        <span className="block text-xs font-extrabold text-[#1F242B] mb-1.5">
          الشخصية اللي بترافقك (تقدر تغيّرها بنفسك في أي وقت)
        </span>
        <div className="flex gap-2 max-w-md">
          {(
            [
              ["boy", "رفيق 🧒"],
              ["girl", "رفيقة 👧"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={character === value}
              data-testid={`student-character-${value}`}
              onClick={() => setCharacter(value)}
              className={`min-h-[44px] flex-1 rounded-xl px-3 py-2 text-sm font-extrabold cursor-pointer transition-all ${
                character === value
                  ? "bg-[#7A4FB5] text-[#FFFDF9] ring-2 ring-[#7A4FB5]/40"
                  : "bg-[#FFFDF9] text-[#1F242B] border border-[#E4D9C8] hover:border-[#7A4FB5]/60"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
