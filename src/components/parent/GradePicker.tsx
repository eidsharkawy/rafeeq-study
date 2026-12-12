"use client";

import React, { useState } from "react";
import {
  COLLEGE_TYPES,
  GRADE_OPTIONS,
  MAIN_STAGE_CARDS,
  composeGradeValue,
  parseGrade,
  type GradeOption,
} from "@/lib/grades";

/**
 * اختيار المرحلة والصف الدراسي بـ 4 خانات واضحة:
 * ابتدائي · إعدادي · ثانوي · كلية أو جامعة (+ زر رياض أطفال KG).
 * عند الضغط على أي خانة يظهر اختيار الصف، وفي الكلية يظهر أيضاً اختيار نوع الكلية.
 */
export function GradePicker({
  value,
  onChange,
  className = "",
  compact = false,
}: {
  value: string;
  onChange: (value: string) => void;
  className?: string;
  compact?: boolean;
}) {
  const { option, specialty } = parseGrade(value);
  const [prevValue, setPrevValue] = useState(value);
  const [stageOverride, setStageOverride] = useState<GradeOption["stage"] | null>(null);
  const [customCollegeOpen, setCustomCollegeOpen] = useState(false);
  if (prevValue !== value) {
    setPrevValue(value);
    if (stageOverride !== null) setStageOverride(null);
  }

  const activeStage: GradeOption["stage"] = stageOverride ?? option?.stage ?? "primary";
  const stageOptions = GRADE_OPTIONS.filter((o) => o.stage === activeStage);
  const selected = option?.stage === activeStage ? option.value : stageOptions[0]?.value || "";
  const isUni = activeStage === "university";
  const isKnownCollege = Boolean(
    specialty && COLLEGE_TYPES.some((c) => c === specialty.trim())
  );

  const handleStageSelect = (stage: GradeOption["stage"]) => {
    setStageOverride(stage);
    const list = GRADE_OPTIONS.filter((o) => o.stage === stage);
    if (!option || option.stage !== stage) {
      if (list[0]) {
        onChange(composeGradeValue(list[0].value, stage === "university" ? specialty : ""));
      }
    }
  };

  const handleGradeSelect = (optValue: string) => {
    setStageOverride(null);
    onChange(composeGradeValue(optValue, isUni ? specialty : ""));
  };

  const handleCollegeSelect = (collegeName: string) => {
    setCustomCollegeOpen(false);
    const yearValue = option?.stage === "university" ? option.value : stageOptions[0]?.value || "سنة أولى جامعة";
    onChange(composeGradeValue(yearValue, collegeName));
  };

  const gridPad = compact ? "p-2.5" : "p-3";

  return (
    <div className={`space-y-3 ${className}`} data-testid="grade-picker">
      {/* 1) الأربع خانات الرئيسية للمراحل */}
      <div
        role="radiogroup"
        aria-label="المرحلة التعليمية"
        className="grid grid-cols-2 gap-2"
      >
        {MAIN_STAGE_CARDS.map((card) => {
          const active = activeStage === card.stage;
          return (
            <button
              key={card.stage}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => handleStageSelect(card.stage)}
              className={`${gridPad} rounded-2xl border-2 text-right transition-all cursor-pointer flex items-center gap-2.5 min-h-[52px] ${
                active
                  ? "border-[#146B5E] bg-[#146B5E]/10 shadow-xs"
                  : "border-[#E4D9C8] bg-[#FAF6EE] hover:border-[#2457A7]/50"
              }`}
            >
              <span className="text-xl sm:text-2xl leading-none shrink-0" aria-hidden="true">
                {card.emoji}
              </span>
              <span className="min-w-0">
                <span className="block font-extrabold text-xs sm:text-sm text-[#1F242B]">
                  {card.label}
                </span>
                <span className="block text-[10px] sm:text-[11px] font-bold text-[#5C6370]">
                  {card.hint}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      {/* مرحلة رياض الأطفال متاحة أيضاً بزر منفصل خفيف */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <button
          type="button"
          onClick={() => handleStageSelect("kg")}
          aria-pressed={activeStage === "kg"}
          className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border cursor-pointer transition-colors ${
            activeStage === "kg"
              ? "border-[#9A6B16] bg-[#E6A817]/18 text-[#7A5A12]"
              : "border-[#E4D9C8] bg-[#FFFDF9] text-[#5C6370] hover:border-[#9A6B16]/50"
          }`}
        >
          🐣 رياض أطفال (KG1 / KG2)
        </button>
        {value && (
          <span className="text-xs font-extrabold text-[#146B5E] bg-[#146B5E]/10 px-2.5 py-1 rounded-full">
            المختار: {value}
          </span>
        )}
      </div>

      {/* 2) اختيار الصف داخل المرحلة المختارة */}
      <div className="p-3 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] space-y-2.5">
        <div className="text-xs font-extrabold text-[#5C6370]">
          {isUni ? "اختار السنة الدراسية:" : "اختار الصف:"}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
          {stageOptions.map((o) => {
            const picked = selected === o.value;
            const shortLabel = isUni ? o.value.replace(/\s*جامعة$/, "") : o.value;
            return (
              <button
                key={o.key}
                type="button"
                aria-pressed={picked}
                onClick={() => handleGradeSelect(o.value)}
                className={`px-2.5 py-2 rounded-xl border text-xs font-extrabold cursor-pointer min-h-[40px] transition-all ${
                  picked
                    ? "border-[#2457A7] bg-[#2457A7] text-[#FFFDF9] shadow-xs"
                    : "border-[#E4D9C8] bg-[#FFFDF9] text-[#1F242B] hover:border-[#2457A7]/60"
                }`}
              >
                {shortLabel}
              </button>
            );
          })}
        </div>

        {/* 3) في حالة الكلية أو الجامعة: اختيار نوع الكلية */}
        {isUni && (
          <div className="pt-2 border-t border-[#E4D9C8] space-y-2">
            <div className="text-xs font-extrabold text-[#5C6370]">اختار نوع الكلية:</div>
            <div className="flex flex-wrap gap-1.5">
              {COLLEGE_TYPES.map((college) => {
                const active = specialty.trim() === college;
                return (
                  <button
                    key={college}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleCollegeSelect(college)}
                    className={`px-2.5 py-1.5 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                      active
                        ? "border-[#146B5E] bg-[#146B5E] text-[#FFFDF9]"
                        : "border-[#E4D9C8] bg-[#FFFDF9] text-[#1F242B] hover:border-[#146B5E]/60"
                    }`}
                  >
                    {college}
                  </button>
                );
              })}
              <button
                type="button"
                aria-pressed={customCollegeOpen || (Boolean(specialty) && !isKnownCollege)}
                onClick={() => setCustomCollegeOpen((v) => !v)}
                className={`px-2.5 py-1.5 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                  customCollegeOpen || (Boolean(specialty) && !isKnownCollege)
                    ? "border-[#C44A20] bg-[#C44A20] text-[#FFFDF9]"
                    : "border-[#E4D9C8] bg-[#FFFDF9] text-[#5C6370] hover:border-[#C44A20]/60"
                }`}
              >
                كلية أخرى…
              </button>
            </div>
            {(customCollegeOpen || !isKnownCollege) && (
              <input
                type="text"
                value={specialty}
                onChange={(e) => {
                  const yearVal =
                    option?.stage === "university"
                      ? option.value
                      : stageOptions[0]?.value || "سنة أولى جامعة";
                  onChange(composeGradeValue(yearVal, e.target.value));
                }}
                placeholder="أو اكتب اسم الكلية / التخصص هنا (مثال: ألسن / فنون جميلة)"
                className="w-full px-3.5 py-2 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] text-xs sm:text-sm font-bold outline-none focus:border-[#2457A7]"
              />
            )}
          </div>
        )}
      </div>

      {!option && value && (
        <div className="text-[11px] text-[#9A6B16] font-bold">
          الصف الحالي «{value}» مش من القائمة، اختار من الخانات اللي فوق.
        </div>
      )}
    </div>
  );
}
