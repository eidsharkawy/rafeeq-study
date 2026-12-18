"use client";

import React from "react";

/**
 * Arabic date picker built from three selects (يوم / شهر / سنة).
 * Native <input type="date"> renders in the browser's own locale —
 * on Abu Hazem's tablet it showed the American mm/dd/yyyy format,
 * which he flagged on video 2026-12-18. This component always shows
 * Arabic month names and day/month/year order, and keeps the value
 * format unchanged: "yyyy-mm-dd" (or "" when incomplete).
 */
export const AR_MONTHS = [
  "يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
  "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر",
];

export function DateField({
  value,
  onChange,
  yearFrom,
  yearTo,
  testId,
  selectClassName,
  dir = "rtl",
}: {
  value: string;
  onChange: (value: string) => void;
  yearFrom: number;
  yearTo: number;
  testId?: string;
  selectClassName?: string;
  dir?: "rtl" | "ltr";
}) {
  const [y, m, d] = (value || "").split("-");
  const year = y || "";
  const month = m || "";
  const day = d || "";
  const cls =
    selectClassName ||
    "px-2.5 py-2.5 min-h-[44px] rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] text-sm font-bold outline-none focus:border-[#2457A7] cursor-pointer";

  const emit = (ny: string, nm: string, nd: string) => {
    if (ny && nm && nd) {
      onChange(`${ny}-${nm.padStart(2, "0")}-${nd.padStart(2, "0")}`);
    } else {
      onChange("");
    }
  };

  const years: number[] = [];
  for (let yy = yearTo; yy >= yearFrom; yy--) years.push(yy);

  return (
    <span className="inline-flex flex-wrap items-center gap-1.5" dir={dir} data-testid={testId}>
      <select
        aria-label="اليوم"
        className={cls}
        value={day ? String(Number(day)) : ""}
        onChange={(e) => emit(year, month, e.target.value)}
      >
        <option value="">يوم</option>
        {Array.from({ length: 31 }, (_, i) => i + 1).map((n) => (
          <option key={n} value={n}>{n}</option>
        ))}
      </select>
      <select
        aria-label="الشهر"
        className={cls}
        value={month ? String(Number(month)) : ""}
        onChange={(e) => emit(year, e.target.value, day)}
      >
        <option value="">شهر</option>
        {AR_MONTHS.map((name, i) => (
          <option key={name} value={i + 1}>{name}</option>
        ))}
      </select>
      <select
        aria-label="السنة"
        className={cls}
        value={year}
        onChange={(e) => emit(e.target.value, month, day)}
      >
        <option value="">سنة</option>
        {years.map((n) => (
          <option key={n} value={n}>{n}</option>
        ))}
      </select>
    </span>
  );
}
