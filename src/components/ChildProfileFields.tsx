"use client";

import React from "react";
import { Cake, Sparkles } from "lucide-react";
import {
  ageLabelAr,
  suggestGenderFromName,
  type ChildGender,
} from "@/lib/child-profile-core";

/**
 * Phase 1 student-profile fields: gender (ولد/بنت) + birth date with the age
 * computed live from it. Shared by add-student, parent edit and student
 * settings. A name-based gender suggestion is only a chip the parent/student
 * taps to confirm — it is never applied on its own.
 */
export function ChildProfileFields({
  name,
  gender,
  birthDate,
  onGenderChange,
  onBirthDateChange,
  idPrefix,
}: {
  name: string;
  gender: ChildGender | null;
  birthDate: string;
  onGenderChange: (gender: ChildGender | null) => void;
  onBirthDateChange: (birthDate: string) => void;
  idPrefix: string;
}) {
  const suggestion = gender === null ? suggestGenderFromName(name) : null;
  const age = ageLabelAr(birthDate || null);
  const today = new Date().toISOString().slice(0, 10);

  const genderBtn = (value: ChildGender | null, label: string) => (
    <button
      key={label}
      type="button"
      aria-pressed={gender === value}
      data-testid={`${idPrefix}-gender-${value ?? "unset"}`}
      onClick={() => onGenderChange(value)}
      className={`min-h-[44px] flex-1 rounded-xl px-3 py-2 text-sm font-extrabold cursor-pointer transition-all ${
        gender === value
          ? "bg-[#146B5E] text-[#FFFDF9] ring-2 ring-[#146B5E]/40"
          : "bg-[#FFFDF9] text-[#1F242B] border border-[#E4D9C8] hover:border-[#146B5E]/60"
      }`}
    >
      {label}
    </button>
  );

  return (
    <div className="p-3.5 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] space-y-3" data-testid={`${idPrefix}-profile-fields`}>
      <div>
        <span className="block text-xs font-extrabold text-[#1F242B] mb-1.5">
          الطالب ولد ولا بنت؟
        </span>
        <div className="flex gap-2">
          {genderBtn("boy", "ولد 🧒")}
          {genderBtn("girl", "بنت 👧")}
          {genderBtn(null, "لسه مش متحدد")}
        </div>
        {suggestion && (
          <button
            type="button"
            data-testid={`${idPrefix}-gender-suggestion`}
            onClick={() => onGenderChange(suggestion)}
            className="mt-2 inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#2457A7]/10 border border-[#2457A7]/30 px-3 py-2 text-xs font-extrabold text-[#2457A7] cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>
              اقتراح من الاسم: {suggestion === "girl" ? "بنت" : "ولد"} — دوس هنا لو صح،
              أو اختار بنفسك فوق
            </span>
          </button>
        )}
        <p className="text-[11px] font-bold text-[#5C6370] mt-1.5 leading-relaxed">
          على أساس الاختيار ده رفيق/رفيقة بيظهر تلقائياً، والطالب يقدر يغيّر الشخصية
          بنفسه في أي وقت من إعداداته أو المتجر.
        </p>
      </div>
      <div>
        <label htmlFor={`${idPrefix}-birth-date`} className="block text-xs font-extrabold text-[#1F242B] mb-1.5">
          تاريخ الميلاد (اختياري)
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <input
            id={`${idPrefix}-birth-date`}
            data-testid={`${idPrefix}-birth-date`}
            type="date"
            dir="ltr"
            max={today}
            value={birthDate}
            onChange={(e) => onBirthDateChange(e.target.value)}
            className="px-3.5 py-2.5 min-h-[44px] rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] text-sm font-bold outline-none focus:border-[#2457A7]"
          />
          {age ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#146B5E]/12 px-3 py-1.5 text-xs font-extrabold text-[#146B5E]">
              <Cake className="w-3.5 h-3.5" aria-hidden="true" />
              العمر: {age}
            </span>
          ) : (
            <span className="text-[11px] font-bold text-[#5C6370]">
              العمر بيتحسب لوحده من تاريخ الميلاد
            </span>
          )}
          {birthDate && (
            <button
              type="button"
              onClick={() => onBirthDateChange("")}
              className="text-[11px] font-extrabold text-[#C93B3B] cursor-pointer min-h-[44px] px-2"
            >
              مسح التاريخ
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
