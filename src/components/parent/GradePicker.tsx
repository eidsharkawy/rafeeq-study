"use client";

import React from "react";
import { composeGradeValue, GRADE_OPTIONS, GRADE_STAGE_LABELS, parseGrade, type GradeOption } from "@/lib/grades";

const STAGES: GradeOption["stage"][] = ["kg", "primary", "prep", "secondary", "university"];

/** Fixed school-year dropdown (KG → university). University adds an optional specialty text. */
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
  const selected = option?.value || "";
  const isUni = option?.stage === "university";
  const base = compact
    ? "px-3.5 py-2 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] text-sm font-bold"
    : "w-full px-4 py-2.5 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] text-sm font-bold outline-none focus:border-[#2457A7]";
  return (
    <div className={`space-y-2 ${className}`}>
      <select
        value={selected}
        onChange={(e) => onChange(composeGradeValue(e.target.value, isUni ? specialty : ""))}
        className={base}
        aria-label="الصف الدراسي"
        data-testid="grade-picker"
      >
        <option value="" disabled>
          اختار الصف الدراسي
        </option>
        {STAGES.map((stage) => (
          <optgroup key={stage} label={GRADE_STAGE_LABELS[stage]}>
            {GRADE_OPTIONS.filter((o) => o.stage === stage).map((o) => (
              <option key={o.key} value={o.value}>
                {o.value}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      {!option && value && (
        <div className="text-[11px] text-[#9A6B16] font-bold">الصف الحالي «{value}» مش من القائمة، اختار الصف الصح.</div>
      )}
      {isUni && (
        <input
          type="text"
          value={specialty}
          onChange={(e) => onChange(composeGradeValue(selected, e.target.value))}
          placeholder="التخصص / الكلية (مثال: صيدلة إكلينيكية)"
          className={base}
        />
      )}
    </div>
  );
}
