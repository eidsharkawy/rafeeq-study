"use client";

import React, { useState } from "react";
import { FolderIcon, SUBJECT_META } from "@/components/SubjectBadge";
import type { Folder } from "@/lib/types";

/**
 * Subject card visual: the uploaded book's cover (first PDF page) when the
 * folder has one, otherwise the subject icon. A failed cover load falls back
 * to the icon too, so a missing book file never breaks the card.
 */
export function FolderCover({
  folder,
  variant = "card",
}: {
  folder: Pick<Folder, "name" | "icon" | "subject_type" | "color" | "cover_url">;
  variant?: "card" | "hero" | "small";
}) {
  const [failed, setFailed] = useState(false);
  const meta = SUBJECT_META[folder.subject_type] || SUBJECT_META.other;
  const sizes = {
    card: "w-[4.5rem] h-24",
    hero: "w-20 h-[6.75rem] sm:w-24 sm:h-32",
    small: "w-11 h-[3.75rem]",
  } as const;
  const iconSizes = {
    card: "w-13 h-13",
    hero: "w-14 h-14",
    small: "w-11 h-11",
  } as const;

  if (folder.cover_url && !failed) {
    return (
      <img
        src={folder.cover_url}
        alt={`غلاف كتاب ${folder.name}`}
        loading="lazy"
        onError={() => setFailed(true)}
        className={`${sizes[variant]} object-cover rounded-xl border border-[#E4D9C8] bg-[#F2EADB] shadow-sm shrink-0`}
      />
    );
  }

  return (
    <div
      className={`${iconSizes[variant]} rounded-2xl flex items-center justify-center shrink-0 text-[#FFFDF9]`}
      style={{ backgroundColor: folder.color || meta.color }}
      aria-hidden="true"
    >
      <FolderIcon
        icon={folder.icon}
        subjectType={folder.subject_type}
        className={variant === "hero" ? "w-7 h-7" : variant === "card" ? "w-6 h-6" : "w-5 h-5"}
      />
    </div>
  );
}
