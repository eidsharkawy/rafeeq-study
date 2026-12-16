"use client";

import React, { useState } from "react";
import { AlertCircle, Check, Sparkles } from "lucide-react";
import { useApp } from "./AppProvider";
import { RafiqAvatar } from "./learn/RafiqAvatar";
import { STUDENT_THEMES, type StudentThemeId } from "@/lib/student-themes";

/**
 * «مظهر رفيق» — student theme selector inside «إعداداتي» (/levels).
 * Shows three preview cards (ريترو / كرتوني / أنمي), each displaying both
 * Rafiq & Rafiqa (happy expression), a mini palette strip, and clear active state.
 */
export function StudentThemePicker() {
  const { studentTheme, setStudentTheme } = useApp();
  const [savingId, setSavingId] = useState<StudentThemeId | null>(null);
  const [error, setError] = useState("");

  const handleSelect = async (nextId: StudentThemeId) => {
    setError("");
    if (nextId === studentTheme && !savingId) return;
    setSavingId(nextId);
    const result = await setStudentTheme(nextId);
    setSavingId(null);
    if (!result.ok) {
      setError(result.error || "معرفناش نحفظ المظهر دلوقتي. جرّب تاني.");
    }
  };

  return (
    <div className="space-y-3" data-testid="student-theme-picker">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3
            id="student-theme-heading"
            className="text-base sm:text-lg font-extrabold text-[#1F242B] flex items-center gap-2"
          >
            <Sparkles className="w-5 h-5 text-[#C44A20] shrink-0" aria-hidden="true" />
            <span>مظهر رفيق</span>
          </h3>
          <p className="text-xs sm:text-sm font-bold text-[#5C6370] mt-0.5">
            اختار الشكل والشخصيات اللي تحبها — بيتطبق على التطبيق كله فوراً
          </p>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          data-testid="student-theme-error"
          className="flex items-center gap-2 rounded-2xl border border-[#C93B3B]/35 bg-[#C93B3B]/10 px-3.5 py-2.5 text-sm font-extrabold text-[#C93B3B]"
        >
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <div
        role="group"
        aria-labelledby="student-theme-heading"
        className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3.5"
      >
        {STUDENT_THEMES.map((t) => {
          const isActive = studentTheme === t.id;
          const isBusy = savingId === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => void handleSelect(t.id)}
              aria-pressed={isActive}
              data-testid={`theme-card-${t.id}`}
              data-active={isActive ? "true" : "false"}
              className={`group relative flex flex-col justify-between gap-2 rounded-3xl border-2 p-3 text-right min-h-[44px] w-full min-w-0 transition-all cursor-pointer ${
                isActive
                  ? "border-[#146B5E] bg-[#146B5E]/10 ring-4 ring-[#146B5E]/25"
                  : "border-[#E4D9C8] bg-[#FFFDF9] hover:border-[#146B5E]/55"
              }`}
            >
              {/* Preview stage with both characters (boy + girl, happy) */}
              <div
                className="relative flex items-end justify-center gap-2 rounded-2xl border px-2 pt-2 pb-1 overflow-hidden min-h-[92px]"
                style={{
                  backgroundColor: t.previewBg,
                  borderColor: t.previewBorder,
                }}
              >
                {isActive && (
                  <span
                    data-testid={`theme-active-badge-${t.id}`}
                    className="absolute top-1.5 start-1.5 z-20 inline-flex items-center gap-1 rounded-full bg-[#146B5E] px-2.5 py-0.5 text-[11px] font-extrabold text-[#FFFDF9] shadow-xs"
                  >
                    <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>المستخدم الآن</span>
                  </span>
                )}
                <div className="flex items-end justify-center gap-2 pt-3 w-full min-w-0">
                  <RafiqAvatar
                    mood="happy"
                    character="boy"
                    studentTheme={t.id}
                    equipped={{}}
                    idle={false}
                    className="w-[62px] sm:w-[74px]"
                  />
                  <RafiqAvatar
                    mood="happy"
                    character="girl"
                    studentTheme={t.id}
                    equipped={{}}
                    idle={false}
                    className="w-[62px] sm:w-[74px]"
                  />
                </div>
              </div>

              {/* Theme name, tagline & mini palette strip */}
              <div className="space-y-1.5 w-full min-w-0">
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <span className="font-extrabold text-sm sm:text-base text-[#1F242B] truncate">
                    {t.name}
                  </span>
                  {isBusy ? (
                    <span className="text-[11px] font-bold text-[#5C6370] shrink-0">جاري الحفظ...</span>
                  ) : isActive ? (
                    <Check className="w-4 h-4 text-[#146B5E] shrink-0" aria-hidden="true" />
                  ) : null}
                </div>
                <p className="text-xs font-bold text-[#5C6370] leading-snug">
                  {t.tagline}
                </p>
                {/* Mini palette strip */}
                <div
                  className="flex items-center gap-1.5"
                  aria-hidden="true"
                  data-testid={`theme-palette-${t.id}`}
                >
                  {t.swatches.map((hex, i) => (
                    <span
                      key={i}
                      className="h-3.5 flex-1 rounded-full border border-black/15"
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
