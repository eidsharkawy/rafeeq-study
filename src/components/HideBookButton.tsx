"use client";

import React, { useState } from "react";
import { Eye, EyeOff } from "lucide-react";

/** Per-student hide/show toggle for a shared book or subject. Other students are not affected. */
export function HideBookButton({
  folderId,
  hidden,
  childId,
  onChange,
  className = "",
}: {
  folderId: string;
  hidden: boolean;
  childId?: string | null;
  onChange: (hidden: boolean) => void;
  className?: string;
}) {
  const [busy, setBusy] = useState(false);
  const toggle = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (busy) return;
    setBusy(true);
    try {
      const q = childId ? `?childId=${encodeURIComponent(childId)}` : "";
      const res = await fetch(`/api/folders/${folderId}/hidden${q}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hidden: !hidden }),
      });
      if (res.ok) onChange(!hidden);
    } finally {
      setBusy(false);
    }
  };
  return (
    <button
      type="button"
      onClick={toggle}
      disabled={busy}
      title={hidden ? "إظهار الكتاب ده عندي" : "إخفاء الكتاب ده من عندي بس"}
      aria-label={hidden ? "إظهار" : "إخفاء"}
      className={`inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-xl text-[11px] font-bold border transition-colors ${
        hidden
          ? "bg-[#146B5E]/10 text-[#146B5E] border-[#146B5E]/30 hover:bg-[#146B5E]/20"
          : "bg-[#FFFDF9] text-[#5C6370] border-[#E4D9C8] hover:bg-[#F2EADB]"
      } ${busy ? "opacity-60" : ""} ${className}`}
    >
      {hidden ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
      <span>{hidden ? "إظهار" : "إخفاء"}</span>
    </button>
  );
}

/** "Show hidden books" switch shown when the student hid at least one book. */
export function ShowHiddenToggle({
  count,
  showing,
  onToggle,
}: {
  count: number;
  showing: boolean;
  onToggle: () => void;
}) {
  if (count === 0) return null;
  return (
    <button
      type="button"
      onClick={onToggle}
      className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl text-xs font-bold bg-[#F2EADB] text-[#1F242B] hover:bg-[#E9DDC8]"
    >
      {showing ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
      <span>{showing ? "اخفي الكتب المخفية" : `عرض الكتب المخفية (${count})`}</span>
    </button>
  );
}
