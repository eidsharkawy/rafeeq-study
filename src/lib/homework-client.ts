"use client";

import type { HomeworkAnnotations } from "./annotations";

/** Shrink a camera photo before upload (max side 1600px JPEG), keeping text readable for the AI. */
export async function compressImage(file: File, maxSide = 1600, quality = 0.82): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bitmap, 0, 0, w, h);
    bitmap.close?.();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    return blob && blob.size < file.size ? blob : file;
  } catch {
    return file;
  }
}

export const SUBJECT_LABELS: Record<string, string> = {
  arabic: "عربي",
  english: "إنجليزي",
  math: "رياضيات",
  science: "علوم",
  social: "دراسات",
  religion: "دين",
  other: "واجب",
};

export const MODE_LABELS: Record<string, string> = {
  guided: "حل مع رفيق",
  solo: "حل لوحده",
};

export function formatRiyadhDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat("ar-EG", {
      timeZone: "Asia/Riyadh",
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

export interface HwQuestion {
  index: number;
  text: string;
  kind: string;
  choices: string[];
  hints_total: number;
  hints_shown: string[];
  solution: { steps: string[]; final_answer: string } | null;
  revealed: boolean;
  solved: boolean;
  thread: Array<{ role: "rafeeq" | "kid"; text: string }>;
}

export interface HwResultItem {
  index: number;
  verdict: "correct" | "partial" | "wrong";
  feedback: string;
}

export interface HwSession {
  id: string;
  title: string;
  subject: string;
  mode: "guided" | "solo" | null;
  status: "new" | "ready" | "done";
  images: Array<{ index: number; kind: "page" | "answer" }>;
  questions: HwQuestion[];
  answers: Record<string, string>;
  annotations: HomeworkAnnotations;
  result: { items: HwResultItem[]; summary: string; correct: number } | null;
  hints_used: number;
  solutions_shown: number;
  score: number | null;
  total: number | null;
  created_at: string;
}

export interface HwListItem {
  id: string;
  title: string;
  subject: string;
  mode: "guided" | "solo" | null;
  status: "new" | "ready" | "done";
  questions_count: number;
  solved_count: number;
  hints_used: number;
  solutions_shown: number;
  score: number | null;
  total: number | null;
  correct: number | null;
  annotated: boolean;
  created_at: string;
}

export interface HwBook {
  id: string;
  title: string;
  page_count: number;
  page_offset: number;
  size_mb: number;
  created_at: string;
  subject_type: string;
  term?: string;
  origin: string;
  can_manage: boolean;
}

/** True when the text is mostly Latin letters (English question) so it renders LTR. */
export function isLatin(text: string): boolean {
  const latin = (text.match(/[A-Za-z]/g) || []).length;
  const arabic = (text.match(/[\u0600-\u06FF]/g) || []).length;
  return latin > arabic;
}
