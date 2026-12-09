"use client";

import React, { useRef, useState } from "react";
import { Camera, Check, Loader2, Plus, ScanText, ShieldCheck, Sparkles, Trash2, X } from "lucide-react";
import { compressImageFile } from "@/lib/pdf-client";
import { OTHER_SOURCES_UNIT_NAME, OTHER_SOURCES_VALUE } from "@/lib/other-sources-core";

export interface CameraFolderOption {
  id: string;
  label: string;
}

interface ScanResponse {
  pages: Array<{ page_number: number; text: string }>;
  page_start: number | null;
  page_end: number | null;
  suggestion: { folder_id: string; label: string; confidence: number; reason: string } | null;
}

const MAX_PAGES = 8;

/**
 * Snap book pages with the phone camera -> OCR + suggested unit -> student confirms -> saved as a source in
 * the shared grade library -> optional "ولّد محتوى" with the normal pipeline (auto-verify + book-page fact check).
 */
export function CameraPagesUpload({
  folders,
  defaultFolderId,
  canGenerate,
  onSaved,
  defaultOtherSources = false,
}: {
  folders: CameraFolderOption[];
  defaultFolderId?: string;
  canGenerate: boolean;
  onSaved?: () => Promise<void> | void;
  /** Extra pages land in the standalone «المصادر الأخرى» unit by default. */
  defaultOtherSources?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [photos, setPhotos] = useState<Array<{ file: File; url: string }>>([]);
  const [busy, setBusy] = useState<"" | "scan" | "save" | "gen">("");
  const [error, setError] = useState("");
  const [scan, setScan] = useState<ScanResponse | null>(null);
  const [text, setText] = useState("");
  const [folderId, setFolderId] = useState(
    defaultOtherSources ? OTHER_SOURCES_VALUE : defaultFolderId || ""
  );
  const [saved, setSaved] = useState<{ id: string; name: string } | null>(null);
  const [notice, setNotice] = useState("");

  const reset = () => {
    photos.forEach((p) => URL.revokeObjectURL(p.url));
    setPhotos([]);
    setScan(null);
    setText("");
    setSaved(null);
    setNotice("");
    setError("");
  };

  const addPhotos = async (list: FileList | null) => {
    if (!list?.length) return;
    setError("");
    const next = [...photos];
    for (const f of Array.from(list)) {
      if (next.length >= MAX_PAGES) {
        setError(`أقصى عدد ${MAX_PAGES} صفحات في المرة`);
        break;
      }
      if (!f.type.startsWith("image/")) continue;
      const small = await compressImageFile(f, 1800);
      next.push({ file: small, url: URL.createObjectURL(small) });
    }
    setPhotos(next);
    setScan(null);
    setSaved(null);
    if (inputRef.current) inputRef.current.value = "";
  };

  const removePhoto = (i: number) => {
    URL.revokeObjectURL(photos[i].url);
    setPhotos(photos.filter((_, j) => j !== i));
    setScan(null);
  };

  const runScan = async () => {
    setBusy("scan");
    setError("");
    try {
      const fd = new FormData();
      fd.append("candidates", JSON.stringify(folders.map((f) => f.id)));
      photos.forEach((p, i) => fd.append("files", p.file, p.file.name || `page-${i + 1}.jpg`));
      const res = await fetch("/api/camera/scan", { method: "POST", body: fd });
      const data = (await res.json().catch(() => ({}))) as ScanResponse & { error?: string };
      if (!res.ok) throw new Error(data.error || "تعذر قراءة الصفحات");
      setScan(data);
      setText(
        data.pages
          .map((p) => (p.page_number > 0 ? `(ص ${p.page_number}): ${p.text}` : p.text))
          .join("\n\n")
      );
      if (!defaultOtherSources) {
        if (data.suggestion?.folder_id) setFolderId(data.suggestion.folder_id);
        else if (!folderId && folders[0]) setFolderId(folders[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر قراءة الصفحات");
    } finally {
      setBusy("");
    }
  };

  const save = async () => {
    if (!folderId || !text.trim()) return;
    setBusy("save");
    setError("");
    try {
      const range =
        scan?.page_start && scan?.page_end ? ` (ص ${scan.page_start}-${scan.page_end})` : "";
      const name = `صفحات مصوّرة${range}`;
      const toOtherSources = folderId === OTHER_SOURCES_VALUE;
      const res = await fetch("/api/sources", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          folder_id: toOtherSources ? defaultFolderId || folders[0]?.id : folderId,
          other_sources: toOtherSources,
          source_name: name,
          source_type: "image",
          summary_text: text.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "تعذر حفظ الصفحات");
      setSaved({ id: data.source.id, name: data.source.source_name });
      setNotice(
        folderId === OTHER_SOURCES_VALUE
          ? `اتحفظت الصفحات في وحدة «${OTHER_SOURCES_UNIT_NAME}» داخل الكتاب، منفصلة عن وحداته الأصلية ✅`
          : "اتحفظت الصفحات في مكتبة الصف، وبقت متاحة لكل زمايلك في نفس الصف ✅"
      );
      await onSaved?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر حفظ الصفحات");
    } finally {
      setBusy("");
    }
  };

  const generate = async () => {
    if (!saved) return;
    setBusy("gen");
    setError("");
    try {
      const res = await fetch(`/api/sources/${saved.id}/generate`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "تعذر التوليد");
      const parts: string[] = [];
      if (data.words) parts.push(`${data.words} كلمة`);
      if (data.cards) parts.push(`${data.cards} بطاقة`);
      if (data.questions) parts.push(`${data.questions} سؤال`);
      setNotice(`اتولّد ${parts.join(" و")} ✨ وهيتراجعوا تلقائي على نص صفحة الكتاب، وأي معلومة غلط هتستخبى.`);
      await onSaved?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر التوليد");
    } finally {
      setBusy("");
    }
  };

  const folderLabel = (id: string) =>
    id === OTHER_SOURCES_VALUE
      ? OTHER_SOURCES_UNIT_NAME
      : folders.find((f) => f.id === id)?.label || "";

  return (
    <div className="rounded-3xl border-2 border-dashed border-[#2457A7]/35 bg-[#2457A7]/5 p-3 sm:p-4 space-y-3" data-testid="camera-upload">
      <div className="flex flex-wrap items-center gap-3">
        <div className="w-11 h-11 rounded-2xl bg-[#2457A7] text-white flex items-center justify-center shrink-0" aria-hidden="true">
          <Camera className="w-6 h-6" />
        </div>
        <div className="flex-1 min-w-[180px]">
          <h3 className="text-base sm:text-lg font-extrabold text-[#1F242B]">
            <span>صوّر صفحات من الكتاب</span>
          </h3>
          <p className="text-xs text-[#5C6370] mt-0.5">صوّر صفحة أو أكتر، وإحنا هنقرا النص ونعرف هي من أنهي درس.</p>
        </div>
        {!saved && photos.length === 0 && (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="min-h-[44px] px-4 rounded-xl bg-[#2457A7] text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer shadow-[0_4px_0_#1B4078] active:translate-y-[3px] active:shadow-[0_1px_0_#1B4078] shrink-0"
          >
            <Camera className="w-5 h-5" />
            <span>افتح الكاميرا</span>
          </button>
        )}
        {(photos.length > 0 || saved) && (
          <button type="button" onClick={reset} className="text-xs font-bold text-[#5C6370] min-h-[44px] px-2 inline-flex items-center gap-1 cursor-pointer shrink-0">
            <X className="w-4 h-4" /> ابدأ من جديد
          </button>
        )}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        capture="environment"
        multiple
        className="hidden"
        data-testid="camera-input"
        onChange={(e) => void addPhotos(e.target.files)}
      />

      {!saved && photos.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {photos.map((p, i) => (
            <div key={p.url} className="relative w-[64px] h-[88px] rounded-xl overflow-hidden border border-[#E4D9C8] bg-white">
              <img src={p.url} alt={`صفحة ${i + 1}`} className="w-full h-full object-cover" />
              <button
                type="button"
                onClick={() => removePhoto(i)}
                className="absolute top-1 left-1 w-7 h-7 rounded-full bg-white/90 text-[#C93B3B] flex items-center justify-center cursor-pointer"
                aria-label="شيل الصورة"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
          {photos.length < MAX_PAGES && (
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="w-[64px] h-[88px] rounded-xl border-2 border-dashed border-[#2457A7]/50 text-[#2457A7] flex flex-col items-center justify-center gap-1 text-[11px] font-bold cursor-pointer bg-white"
            >
              <Plus className="w-5 h-5" />
              <span>صفحة كمان</span>
            </button>
          )}
        </div>
      )}

      {photos.length > 0 && !scan && !saved && (
        <button
          type="button"
          onClick={runScan}
          disabled={busy === "scan"}
          className="tactile-btn tactile-btn-primary min-h-[44px] px-4 rounded-xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
        >
          {busy === "scan" ? <Loader2 className="w-4 h-4 animate-spin" /> : <ScanText className="w-4 h-4" />}
          <span>{busy === "scan" ? "بنقرا الصفحات..." : `اقرا ${photos.length === 1 ? "الصفحة" : `الـ${photos.length} صفحات`}`}</span>
        </button>
      )}

      {scan && !saved && (
        <div className="space-y-3">
          <div className="rounded-2xl bg-white border border-[#E4D9C8] p-3 space-y-2">
            <label htmlFor="camera-folder" className="block text-xs font-extrabold text-[#1F242B]">
              الصفحات دي تبع:
            </label>
            {defaultOtherSources ? (
              <div className="text-xs font-bold text-[#146B5E]">
                الافتراضي: وحدة «{OTHER_SOURCES_UNIT_NAME}» الإضافية، عشان الطالب يركز عليها لوحدها من غير ما تتدمج في وحدات الكتاب. غيّر الاختيار لو عايزها في درس محدد.
                {scan.suggestion ? ` (الصفحات شبه درس: ${scan.suggestion.label})` : ""}
              </div>
            ) : scan.suggestion ? (
              <div className="text-xs font-bold text-[#146B5E]">
                اقتراحنا: {scan.suggestion.label}
                {scan.suggestion.confidence < 0.6 ? " (مش متأكدين قوي، اتأكد بنفسك)" : ""}
              </div>
            ) : (
              <div className="text-xs font-bold text-[#C44A20]">ما عرفناش الدرس، اختاره بنفسك.</div>
            )}
            <select
              id="camera-folder"
              value={folderId}
              onChange={(e) => setFolderId(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] text-sm font-bold"
            >
              {defaultOtherSources && (
                <option value={OTHER_SOURCES_VALUE}>
                  {OTHER_SOURCES_UNIT_NAME} (وحدة إضافية داخل الكتاب)
                </option>
              )}
              {folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <div className="text-xs font-extrabold text-[#1F242B] mb-1">
              النص اللي قريناه{scan.page_start ? ` (ص ${scan.page_start}${scan.page_end !== scan.page_start ? `-${scan.page_end}` : ""})` : ""} — صحّح أي كلمة لو لازم:
            </div>
            <textarea
              rows={8}
              value={text}
              onChange={(e) => setText(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-white border border-[#E4D9C8] text-sm leading-relaxed"
              dir="auto"
            />
          </div>
          <button
            type="button"
            onClick={save}
            disabled={busy === "save" || !folderId || !text.trim()}
            className="tactile-btn tactile-btn-teal min-h-[44px] px-4 rounded-xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {busy === "save" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
            <span>{busy === "save" ? "بنحفظ..." : "تمام، احفظها في مكتبة الصف"}</span>
          </button>
        </div>
      )}

      {saved && (
        <div className="space-y-3">
          <div className="text-xs font-bold text-[#1F242B]">
            «{saved.name}» في {folderLabel(folderId)}
          </div>
          {canGenerate ? (
            <button
              type="button"
              onClick={generate}
              disabled={busy === "gen"}
              className="tactile-btn tactile-btn-primary min-h-[44px] px-4 rounded-xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {busy === "gen" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              <span>{busy === "gen" ? "جاري التوليد..." : "ولّد محتوى"}</span>
            </button>
          ) : (
            <div className="text-xs text-[#5C6370]">التوليد بالذكاء الاصطناعي محتاج صلاحية من ولي الأمر.</div>
          )}
          <div className="text-[11px] text-[#5C6370] flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5 text-[#146B5E]" /> أي محتوى يتولّد بيتراجع تلقائي على نص الصفحات دي.
          </div>
        </div>
      )}

      {notice && (
        <div className="p-3 rounded-2xl bg-[#146B5E]/10 border border-[#146B5E]/30 text-xs font-bold text-[#146B5E]">{notice}</div>
      )}
      {error && (
        <div className="p-3 rounded-2xl bg-[#C93B3B]/10 border border-[#C93B3B]/30 text-xs font-bold text-[#C93B3B]">{error}</div>
      )}
    </div>
  );
}
