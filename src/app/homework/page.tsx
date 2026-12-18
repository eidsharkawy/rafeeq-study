"use client";

import React, { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { BookOpen, Camera, ChevronLeft, ImagePlus, Loader2, NotebookPen, Sparkles, X } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AppProvider";
import { HomeworkBookPicker } from "@/components/HomeworkBookPicker";
import { RetryCard } from "@/components/RetryCard";
import {
  compressImage,
  formatRiyadhDate,
  MODE_LABELS,
  SUBJECT_LABELS,
  type HwListItem,
} from "@/lib/homework-client";

const MAX_PAGES = 4;

function HomeworkPageInner() {
  const router = useRouter();
  const initialBookId = useSearchParams().get("book") || "";
  const { activeChild } = useApp();
  const [picked, setPicked] = useState<Array<{ file: File; url: string }>>([]);
  const [uploading, setUploading] = useState(false);
  const [fromBook, setFromBook] = useState(Boolean(initialBookId));
  const [error, setError] = useState("");
  const [list, setList] = useState<HwListItem[] | null>(null);
  const [listFailed, setListFailed] = useState(false);
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);

  const fetchList = useCallback(
    () =>
      fetch("/api/homework", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((j) => (j.sessions || []) as HwListItem[]),
    []
  );

  const loadList = useCallback(() => {
    setListFailed(false);
    fetchList()
      .then((sessions) => setList(sessions))
      .catch(() => setListFailed(true));
  }, [fetchList]);

  const [prevChildKey, setPrevChildKey] = useState(activeChild?.id ?? "");
  if (prevChildKey !== (activeChild?.id ?? "")) {
    setPrevChildKey(activeChild?.id ?? "");
    setListFailed(false);
  }

  useEffect(() => {
    let alive = true;
    fetchList()
      .then((sessions) => {
        if (alive) setList(sessions);
      })
      .catch(() => {
        if (alive) setListFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [fetchList, activeChild?.id]);

  const pickedRef = useRef(picked);
  useEffect(() => {
    pickedRef.current = picked;
  }, [picked]);
  useEffect(() => () => pickedRef.current.forEach((p) => URL.revokeObjectURL(p.url)), []);

  const addFiles = (files: FileList | null) => {
    setError("");
    if (!files) return;
    const imgs = Array.from(files).filter((f) => f.type.startsWith("image/"));
    if (imgs.length < files.length) setError("اختار صور بس 📷");
    setPicked((prev) => {
      const room = MAX_PAGES - prev.length;
      if (imgs.length > room) setError(`أقصى حاجة ${MAX_PAGES} صور للواجب الواحد`);
      return [...prev, ...imgs.slice(0, Math.max(0, room)).map((file) => ({ file, url: URL.createObjectURL(file) }))];
    });
  };

  const removeAt = (i: number) =>
    setPicked((prev) => {
      if (prev[i]) URL.revokeObjectURL(prev[i].url);
      return prev.filter((_, idx) => idx !== i);
    });

  const goToSession = (json: { session: { id: string }; aiError?: string; quota?: boolean }) => {
    if (json.aiError) {
      try {
        sessionStorage.setItem(`hw-err-${json.session.id}`, JSON.stringify({ message: json.aiError, quota: Boolean(json.quota) }));
      } catch {
        // ignore storage errors
      }
    }
    router.push(`/homework/${json.session.id}`);
  };

  const startFromBook = async (bookId: string, pages: number[]) => {
    if (uploading) return;
    setUploading(true);
    setError("");
    try {
      const res = await fetch("/api/homework", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookId, pages }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.session) {
        setError(json.error || "معرفناش نجهّز الصفحات، جرّب تاني");
        return;
      }
      goToSession(json);
    } catch {
      setError("في مشكلة في النت، جرّب تاني");
    } finally {
      setUploading(false);
    }
  };

  const start = async () => {
    if (picked.length === 0 || uploading) return;
    setUploading(true);
    setError("");
    try {
      const form = new FormData();
      for (const p of picked) {
        const blob = await compressImage(p.file);
        form.append("images", blob, "page.jpg");
      }
      const res = await fetch("/api/homework", { method: "POST", body: form });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.session) {
        setError(json.error || "معرفناش نرفع الصور، جرّب تاني");
        return;
      }
      goToSession(json);
    } catch {
      setError("في مشكلة في النت، جرّب تاني");
    } finally {
      setUploading(false);
    }
  };

  return (
    <AppShell>
      <section className="tactile-card rounded-3xl p-5 sm:p-8 mb-6">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#C44A20]/10 text-[#C44A20] text-xs font-bold mb-2">
          <NotebookPen className="w-3.5 h-3.5" />
          <span>حل الواجب</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1F242B]">صوّر الواجب ويلا نحلّه</h1>
        <p className="text-sm text-[#5C6370] leading-relaxed mt-1.5">
          صوّر صفحة الواجب، وبعدها اختار: تحلّه مع رفيق خطوة بخطوة، أو تحلّه لوحدك وتاخد تلميح لو احتجت ورفيق يصحّحلك.
        </p>

        <input
          ref={cameraRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            addFiles(e.target.files);
            e.target.value = "";
          }}
        />
        <input
          ref={galleryRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => {
            addFiles(e.target.files);
            e.target.value = "";
          }}
        />

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-5">
          <button
            type="button"
            onClick={() => {
              setFromBook(false);
              cameraRef.current?.click();
            }}
            disabled={picked.length >= MAX_PAGES || uploading}
            className="tactile-btn tactile-btn-primary min-h-[56px] rounded-2xl px-5 text-base font-extrabold inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
          >
            <Camera className="w-5 h-5" />
            <span>صوّر الصفحة</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setFromBook(false);
              galleryRef.current?.click();
            }}
            disabled={picked.length >= MAX_PAGES || uploading}
            className="tactile-btn tactile-btn-soft min-h-[56px] rounded-2xl px-5 text-base font-bold inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
          >
            <ImagePlus className="w-5 h-5" />
            <span>اختار من الصور</span>
          </button>
          <button
            type="button"
            onClick={() => setFromBook((v) => !v)}
            aria-pressed={fromBook}
            disabled={uploading}
            className={`tactile-btn min-h-[56px] rounded-2xl px-5 text-base font-bold inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer ${
              fromBook ? "bg-[#1F242B] text-[#FFFDF9]" : "tactile-btn-soft"
            }`}
          >
            <BookOpen className="w-5 h-5" />
            <span>من الكتاب</span>
          </button>
        </div>

        {fromBook && <HomeworkBookPicker busy={uploading} onStart={startFromBook} initialBookId={initialBookId} />}

        {!fromBook && picked.length > 0 && (
          <div className="mt-5 space-y-4">
            <div className="flex flex-wrap gap-3">
              {picked.map((p, i) => (
                <div key={p.url} className="relative w-24 h-32 sm:w-28 sm:h-36 rounded-2xl overflow-hidden border-2 border-[#E4D9C8] bg-[#F2EADB]">
                  <img src={p.url} alt={`صفحة ${i + 1}`} className="w-full h-full object-cover" />
                  <span className="absolute bottom-1 right-1 px-2 py-0.5 rounded-full bg-[#1F242B]/75 text-[#FFFDF9] text-[11px] font-bold">
                    {i + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeAt(i)}
                    aria-label="شيل الصورة"
                    disabled={uploading}
                    className="absolute top-1 left-1 w-11 h-11 -m-1 flex items-center justify-center cursor-pointer"
                  >
                    <span className="w-7 h-7 rounded-full bg-[#FFFDF9] border border-[#E4D9C8] flex items-center justify-center">
                      <X className="w-4 h-4 text-[#C93B3B]" />
                    </span>
                  </button>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={start}
              disabled={uploading}
              className="tactile-btn tactile-btn-teal w-full sm:w-auto min-h-[56px] rounded-2xl px-8 text-base font-extrabold inline-flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
            >
              {uploading ? <Loader2 className="w-5 h-5 animate-spin" /> : <Sparkles className="w-5 h-5" />}
              <span>{uploading ? "رفيق بيقرا الواجب..." : "يلا نبدأ"}</span>
            </button>
          </div>
        )}

        {error && (
          <div role="alert" className="mt-4 rounded-2xl bg-[#C93B3B]/10 border border-[#C93B3B]/30 px-4 py-3 text-sm font-bold text-[#A12F2F]">
            {error}
          </div>
        )}
      </section>

      <section className="mb-8">
        <h2 className="text-lg font-extrabold text-[#1F242B] mb-3 flex items-center gap-2"><NotebookPen className="w-5 h-5 text-[#C44A20]" aria-hidden="true" /> واجباتي</h2>
        {listFailed ? (
          <RetryCard title="واجباتي" onRetry={loadList} className="mb-0" />
        ) : list === null ? (
          <div className="h-24 rounded-3xl bg-[#F2EADB] animate-pulse" />
        ) : list.length === 0 ? (
          <div className="tactile-card rounded-3xl p-6 text-center text-sm text-[#5C6370]">
            لسه مفيش واجبات. صوّر أول واجب ✨
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {list.map((s) => (
              <Link
                key={s.id}
                href={`/homework/${s.id}`}
                className="tactile-card tactile-card-interactive rounded-2xl p-4 min-h-[72px] flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="font-extrabold text-[#1F242B] truncate">{s.title || "واجب جديد"}</div>
                  <div className="text-xs text-[#5C6370] mt-1 flex flex-wrap gap-x-2 gap-y-1">
                    <span>{formatRiyadhDate(s.created_at)}</span>
                    <span>• {SUBJECT_LABELS[s.subject] || "واجب"}</span>
                    {s.mode && <span>• {MODE_LABELS[s.mode]}</span>}
                    {s.questions_count > 0 && <span>• {s.questions_count} سؤال</span>}
                  </div>
                </div>
                <div className="shrink-0 flex items-center gap-2">
                  {s.status === "done" && s.score !== null ? (
                    <span className="px-3 py-1.5 rounded-xl bg-[#146B5E]/10 text-[#146B5E] text-sm font-extrabold">
                      {s.score}%
                    </span>
                  ) : (
                    <span className="px-3 py-1.5 rounded-xl bg-[#C44A20]/10 text-[#C44A20] text-xs font-bold">
                      {s.status === "new" ? "مستني رفيق" : "كمّل"}
                    </span>
                  )}
                  <ChevronLeft className="w-5 h-5 text-[#5C6370]" />
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </AppShell>
  );
}

export default function HomeworkPage() {
  return (
    <Suspense fallback={null}>
      <HomeworkPageInner />
    </Suspense>
  );
}
