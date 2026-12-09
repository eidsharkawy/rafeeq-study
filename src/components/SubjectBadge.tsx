import React from "react";
import {
  BookOpen,
  Calculator,
  Feather,
  FlaskConical,
  Globe2,
  GraduationCap,
  Languages,
  PenLine,
  Leaf,
  Sparkles,
} from "lucide-react";
import type { SubjectType } from "@/lib/types";

export const SUBJECT_META: Record<
  SubjectType,
  { label: string; color: string; bgSoft: string; textColor: string }
> = {
  english: {
    label: "اللغة الإنجليزية",
    color: "#2457A7",
    bgSoft: "bg-[#2457A7]/10",
    textColor: "text-[#2457A7]",
  },
  arabic: {
    label: "اللغة العربية",
    color: "#B85C38",
    bgSoft: "bg-[#B85C38]/10",
    textColor: "text-[#B85C38]",
  },
  science: {
    label: "العلوم",
    color: "#146B5E",
    bgSoft: "bg-[#146B5E]/10",
    textColor: "text-[#146B5E]",
  },
  social: {
    label: "الدراسات الاجتماعية",
    color: "#9A6B16",
    bgSoft: "bg-[#9A6B16]/10",
    textColor: "text-[#9A6B16]",
  },
  math: {
    label: "الرياضيات",
    color: "#6D28D9",
    bgSoft: "bg-[#6D28D9]/10",
    textColor: "text-[#6D28D9]",
  },
  other: {
    label: "مادة عامة",
    color: "#5C6370",
    bgSoft: "bg-[#5C6370]/10",
    textColor: "text-[#5C6370]",
  },
};

export function FolderIcon({
  icon,
  subjectType,
  className = "w-5 h-5",
}: {
  icon?: string;
  subjectType: SubjectType;
  className?: string;
}) {
  if (icon === "graduation-cap") return <GraduationCap className={className} />;
  if (icon === "leaf") return <Leaf className={className} />;
  if (icon === "sparkles") return <Sparkles className={className} />;
  if (icon === "pen-line") return <PenLine className={className} />;
  if (subjectType === "english" || icon === "languages") return <Languages className={className} />;
  if (subjectType === "science" || icon === "flask") return <FlaskConical className={className} />;
  if (subjectType === "arabic" || icon === "feather") return <Feather className={className} />;
  if (subjectType === "social" || icon === "globe") return <Globe2 className={className} />;
  if (subjectType === "math" || icon === "calculator") return <Calculator className={className} />;
  return <BookOpen className={className} />;
}
