"use client";

import React, { useState } from "react";
import { FileText, Image as ImageIcon, Loader2, Pencil, Sparkles, Trash2, Type as TypeIcon, X, Check, Youtube, FolderOpen } from "lucide-react";
import type { LessonSource, SourceType } from "@/lib/types";

const TYPE_META: Record<SourceType, { label: string; Icon: typeof FileText }> = {
  pdf: { label: "PDF", Icon: FileText },
  image: { label: "صور", Icon: ImageIcon },
  text: { label: "نص", Icon: TypeIcon },
};

export function FolderSources({
  sources,
  canGenerate = false,
  onChanged,
}: {
  sources: LessonSource[];
  canGenerate?: boolean;
  onChanged: () => Promise<void> | void;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editSummary, setEditSummary] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);

  if (sources.length === 0) return null;

  const startEdit = (s: LessonSource) => {
    setEditingId(s.id);
    setEditName(s.source_name);
    setEditSummary(s.summary_text);
    setError("");
  };

  const saveEdit = async (id: string) => {
    setBusyId(id);
    setError("");
    try {
      const res = await fetch(`/api/sources/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ source_name: editName, summary_text: editSummary }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "تعذر تعديل المصدر");
      setEditingId(null);
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر تعديل المصدر");
    } finally {
      setBusyId(null);
    }
  };

  const generate = async (s: LessonSource) => {
    setBusyId(s.id);
    setError("");
    setNotice("");
    try {
      const res = await fetch(`/api/sources/${s.id}/generate`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "تعذر التوليد من المصدر");
      const parts: string[] = [];
      if (data.words) parts.push(`${data.words} كلمة`);
      if (data.cards) parts.push(`${data.cards} بطاقة`);
      if (data.questions) parts.push(`${data.questions} سؤال`);
      setNotice(`اتضاف ${parts.join(" و")} من «${s.source_name}» ✨`);
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر التوليد من المصدر");
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (s: LessonSource) => {
    if (!confirm(`تمسح المصدر «${s.source_name}»؟ الملخص بس اللي هيتشال، والكلمات والأسئلة هتفضل.`)) {
      return;
    }
    setBusyId(s.id);
    setError("");
    try {
      const res = await fetch(`/api/sources/${s.id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "تعذر حذف المصدر");
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر حذف المصدر");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="mb-8 space-y-3">
      <h2 className="text-lg sm:text-xl font-extrabold text-[#1F242B] flex items-center gap-2"><FolderOpen className="w-6 h-6 text-[#2457A7]" aria-hidden="true" /> المصادر ({sources.length})</h2>
      {error && (
        <div className="p-3 rounded-2xl bg-[#C93B3B]/10 border border-[#C93B3B]/30 text-xs font-bold text-[#C93B3B]">
          {error}
        </div>
      )}
      {notice && (
        <div className="p-3 rounded-2xl bg-[#146B5E]/10 border border-[#146B5E]/30 text-xs font-bold text-[#146B5E]">
          {notice}
        </div>
      )}
      <div className="space-y-2.5">
        {sources.map((s) => {
          const isVideo = Boolean(s.source_url);
          const meta = isVideo ? { label: "فيديو يوتيوب", Icon: Youtube } : TYPE_META[s.source_type] || TYPE_META.text;
          const Icon = meta.Icon;
          const isOpen = openId === s.id;
          const isEditing = editingId === s.id;
          return (
            <div key={s.id} className="tactile-card rounded-2xl p-4 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setOpenId(isOpen ? null : s.id)}
                  className="flex items-center gap-2.5 text-right flex-1 min-h-[44px] cursor-pointer"
                >
                  <span className="w-10 h-10 rounded-xl bg-[#2457A7]/10 text-[#2457A7] flex items-center justify-center shrink-0">
                    <Icon className="w-5 h-5" />
                  </span>
                  <span>
                    <span className="block font-extrabold text-sm text-[#1F242B]">{s.source_name}</span>
                    <span className="block text-[11px] font-bold text-[#5C6370]">{meta.label}</span>
                  </span>
                </button>
                <div className="flex items-center gap-1">
                  {canGenerate && Boolean(s.summary_text?.trim()) && (
                    <button
                      type="button"
                      onClick={() => generate(s)}
                      disabled={busyId === s.id}
                      className="tactile-btn tactile-btn-teal min-h-[44px] px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {busyId === s.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                      <span>{busyId === s.id ? "جاري التوليد..." : "ولّد بالذكاء الاصطناعي"}</span>
                    </button>
                  )}
                  {s.can_delete && (
                    <>
                      <button
                        type="button"
                        onClick={() => startEdit(s)}
                        disabled={busyId === s.id}
                        className="min-h-[44px] min-w-[44px] rounded-xl text-[#2457A7] hover:bg-[#2457A7]/10 inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
                        aria-label="تعديل المصدر"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => remove(s)}
                        disabled={busyId === s.id}
                        className="min-h-[44px] min-w-[44px] rounded-xl text-[#C93B3B] hover:bg-[#C93B3B]/10 inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
                        aria-label="حذف المصدر"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </>
                  )}
                </div>
              </div>

              {isVideo && s.source_url?.startsWith("https://www.youtube.com/watch?v=") && (
                <a
                  href={s.source_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  dir="ltr"
                  className="tactile-btn tactile-btn-soft min-h-[44px] px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Youtube className="w-4 h-4 text-[#C44A20]" />
                  <span>افتح الفيديو على يوتيوب</span>
                </a>
              )}

              {isEditing ? (
                <div className="space-y-2">
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] text-sm font-bold"
                    placeholder="اسم المصدر"
                  />
                  <textarea
                    rows={5}
                    value={editSummary}
                    onChange={(e) => setEditSummary(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] text-sm"
                    placeholder="ملخص المصدر"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busyId === s.id}
                      onClick={() => saveEdit(s.id)}
                      className="tactile-btn tactile-btn-teal min-h-[44px] px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>{busyId === s.id ? "جاري الحفظ..." : "حفظ"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="tactile-btn tactile-btn-soft min-h-[44px] px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>إلغاء</span>
                    </button>
                  </div>
                </div>
              ) : (
                isOpen && (
                  <p className="text-sm text-[#1F242B] leading-relaxed whitespace-pre-wrap bg-[#FAF6EE] rounded-xl p-3">
                    {s.summary_text}
                  </p>
                )
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
