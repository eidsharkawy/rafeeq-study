"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Bookmark, ChevronLeft, Headphones, Plus, Search, Star, X } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AppProvider";
import { LectureStatus } from "@/components/LectureStatus";
import { LectureUploader } from "@/components/LectureUploader";
import { RetryCard } from "@/components/RetryCard";
import {
  formatClock,
  formatDuration,
  isLectureWorking,
  type PublicLecture,
} from "@/lib/lecture-client";

function folderLabel(l: PublicLecture) {
  return [l.parent_folder_name, l.folder_name].filter(Boolean).join(" / ");
}

function LecturesLibrary() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const scopeFolder = searchParams.get("folder") || "";
  const { activeChild } = useApp();
  const [lectures, setLectures] = useState<PublicLecture[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [folderFilter, setFolderFilter] = useState("all");
  const [favOnly, setFavOnly] = useState(false);
  const [query, setQuery] = useState("");
  const [canUpload, setCanUpload] = useState(false);
  const [showUpload, setShowUpload] = useState(false);
  const [uploadFolder, setUploadFolder] = useState(scopeFolder);
  const [folderOptions, setFolderOptions] = useState<Array<{ id: string; label: string }>>([]);

  const fetchLectures = useCallback(() => {
    const url = scopeFolder ? `/api/lectures?folderId=${encodeURIComponent(scopeFolder)}` : "/api/lectures";
    return fetch(url, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j) => ({ lectures: (j.lectures || []) as PublicLecture[], canUpload: Boolean(j.canUpload) }));
  }, [scopeFolder]);

  const applyLectures = useCallback((result: { lectures: PublicLecture[]; canUpload: boolean }) => {
    setLectures(result.lectures);
    setCanUpload(result.canUpload);
  }, []);

  const load = useCallback(() => {
    setFailed(false);
    fetchLectures()
      .then((result) => applyLectures(result))
      .catch(() => setFailed(true));
  }, [fetchLectures, applyLectures]);

  // The upload target follows the folder in the URL, and a stale failure
  // banner clears when the scope or child changes (render-time reset).
  const scopeKey = `${scopeFolder}|${activeChild?.id ?? ""}`;
  const [prevScopeKey, setPrevScopeKey] = useState(scopeKey);
  if (prevScopeKey !== scopeKey) {
    setPrevScopeKey(scopeKey);
    setUploadFolder(scopeFolder);
    setFailed(false);
  }

  useEffect(() => {
    if (!canUpload) return;
    fetch("/api/folders", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j) => {
        const folders = ((j.folders || []) as Array<{ id: string; name: string; parent_id: string | null; hidden?: boolean; archived?: boolean }>).filter((f) => !f.hidden && !f.archived);
        const byId = new Map(folders.map((f) => [f.id, f]));
        setFolderOptions(
          folders.map((f) => {
            const parent = f.parent_id ? byId.get(f.parent_id) : undefined;
            return { id: f.id, label: [parent?.name, f.name].filter(Boolean).join(" / ") };
          })
        );
      })
      .catch(() => setFolderOptions([]));
  }, [canUpload, activeChild?.id]);

  useEffect(() => {
    let cancelled = false;
    fetchLectures()
      .then((result) => {
        if (!cancelled) applyLectures(result);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [fetchLectures, applyLectures, activeChild?.id]);

  const anyWorking = (lectures || []).some(isLectureWorking);
  useEffect(() => {
    if (!anyWorking) return;
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [anyWorking, load]);

  const folders = useMemo(() => {
    const map = new Map<string, string>();
    for (const l of lectures || []) map.set(l.folder_id, folderLabel(l));
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1], "ar"));
  }, [lectures]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (lectures || []).filter(
      (l) =>
        (folderFilter === "all" || l.folder_id === folderFilter) &&
        (!favOnly || l.favorite) &&
        (!q || l.title.toLowerCase().includes(q) || folderLabel(l).toLowerCase().includes(q))
    );
  }, [lectures, folderFilter, favOnly, query]);

  const toggleFav = async (l: PublicLecture) => {
    setLectures((prev) => (prev || []).map((x) => (x.id === l.id ? { ...x, favorite: !x.favorite } : x)));
    await fetch(`/api/lectures/${l.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ favorite: !l.favorite }),
    }).catch(() => load());
  };

  return (
    <AppShell>
      <section className="mb-5">
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1F242B] flex items-center gap-2">
          <Headphones className="w-7 h-7 text-[#C44A20]" />
          <span>المحاضرات الصوتية</span>
        </h1>
        <p className="text-sm text-[#5C6370] mt-1">
          اسمع المحاضرة بالسرعة اللي تناسبك، وارجع لأي جزء من التفريغ، واحفظ اللحظات المهمة.
        </p>
      </section>

      {canUpload && (
        <div className="mb-5 space-y-3">
          <button
            type="button"
            onClick={() => setShowUpload((v) => !v)}
            aria-expanded={showUpload}
            className="tactile-btn tactile-btn-primary min-h-[44px] px-4 rounded-xl text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer"
          >
            {showUpload ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            <span>{showUpload ? "إغلاق" : "رفع محاضرة صوتية"}</span>
          </button>
          {showUpload && (
            <div className="space-y-3">
              {!scopeFolder && (
                <label className="block">
                  <span className="block text-xs font-bold text-[#5C6370] mb-1">المادة / المجلد</span>
                  <select
                    value={uploadFolder}
                    onChange={(e) => setUploadFolder(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-[#E4D9C8] bg-[#FFFDF9] px-3 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-[#C44A20]/40"
                  >
                    <option value="">اختار المجلد</option>
                    {folderOptions.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {uploadFolder ? (
                <LectureUploader
                  folderId={uploadFolder}
                  onUploaded={() => {
                    setShowUpload(false);
                    load();
                  }}
                />
              ) : (
                <p className="text-sm text-[#5C6370]">اختار المادة الأول عشان ترفع المحاضرة فيها.</p>
              )}
            </div>
          )}
        </div>
      )}

      {scopeFolder && lectures && (
        <div className="mb-3 flex items-center gap-2 text-sm">
          <span className="px-3 py-2 rounded-xl bg-[#F2EADB] font-bold text-[#1F242B]">محاضرات مجلد واحد</span>
          <button
            type="button"
            onClick={() => router.push("/lectures")}
            className="min-h-[44px] px-3 rounded-xl text-[#C44A20] font-bold inline-flex items-center gap-1 hover:bg-[#C44A20]/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
            <span>كل المحاضرات</span>
          </button>
        </div>
      )}

      <div className="mb-5 flex flex-col md:flex-row gap-2">
        <label className="relative flex-1">
          <span className="sr-only">ابحث في المحاضرات</span>
          <Search className="w-4 h-4 text-[#5C6370] absolute top-1/2 -translate-y-1/2 right-3" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ابحث باسم المحاضرة أو المادة"
            className="w-full min-h-[44px] rounded-xl border border-[#E4D9C8] bg-[#FFFDF9] pr-9 pl-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#C44A20]/40"
          />
        </label>
        <label className="md:w-72">
          <span className="sr-only">المادة</span>
          <select
            value={folderFilter}
            onChange={(e) => setFolderFilter(e.target.value)}
            className="w-full min-h-[44px] rounded-xl border border-[#E4D9C8] bg-[#FFFDF9] px-3 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-[#C44A20]/40"
          >
            <option value="all">كل المواد</option>
            {folders.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={() => setFavOnly((v) => !v)}
          aria-pressed={favOnly}
          className={`tactile-btn min-h-[44px] px-4 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
            favOnly ? "bg-[#1F242B] text-[#FFFDF9]" : "tactile-btn-soft"
          }`}
        >
          <Star className={`w-4 h-4 ${favOnly ? "fill-[#E0A526] text-[#E0A526]" : ""}`} />
          <span>المفضلة</span>
        </button>
      </div>

      {failed ? (
        <RetryCard title="المحاضرات الصوتية" onRetry={load} />
      ) : lectures === null ? (
        <div className="space-y-3">
          <div className="h-24 rounded-3xl bg-[#F2EADB] animate-pulse" />
          <div className="h-24 rounded-3xl bg-[#F2EADB] animate-pulse" />
        </div>
      ) : shown.length === 0 ? (
        <div className="tactile-card rounded-3xl p-6 text-center text-sm text-[#5C6370]">
          {lectures.length === 0
            ? "لسه مفيش محاضرات صوتية. ولي الأمر يقدر يرفعها من صفحة أي مادة."
            : "مفيش محاضرات بالفلتر ده."}
        </div>
      ) : (
        <ul className="grid grid-cols-1 lg:grid-cols-2 gap-3 mb-8">
          {shown.map((l) => {
            const pos = l.position_sec || 0;
            const pct = l.duration_sec > 0 ? Math.min(100, Math.round((pos / l.duration_sec) * 100)) : 0;
            return (
              <li key={l.id} className="tactile-card rounded-2xl p-4 space-y-2.5">
                <div className="flex items-start gap-2">
                  <Link href={`/lectures/${l.id}`} className="flex-1 min-w-0 group min-h-[44px]">
                    <div className="font-extrabold text-[#1F242B] group-hover:text-[#C44A20] truncate">{l.title}</div>
                    <div className="text-xs text-[#5C6370] mt-1 flex flex-wrap gap-x-2 gap-y-1">
                      <span className="font-bold">{folderLabel(l)}</span>
                      {l.duration_sec > 0 && <span>• {formatDuration(l.duration_sec)}</span>}
                      {(l.bookmarks_count || 0) > 0 && (
                        <span className="inline-flex items-center gap-0.5">
                          • <Bookmark className="w-3 h-3" /> {l.bookmarks_count}
                        </span>
                      )}
                    </div>
                  </Link>
                  <button
                    type="button"
                    onClick={() => toggleFav(l)}
                    aria-pressed={l.favorite}
                    aria-label={l.favorite ? "شيل من المفضلة" : "ضيف للمفضلة"}
                    className="shrink-0 w-11 h-11 rounded-xl inline-flex items-center justify-center hover:bg-[#F2EADB] cursor-pointer"
                  >
                    <Star className={`w-5 h-5 ${l.favorite ? "fill-[#E0A526] text-[#E0A526]" : "text-[#5C6370]"}`} />
                  </button>
                </div>
                {pos > 5 && l.duration_sec > 0 && (
                  <div className="space-y-1">
                    <div className="h-1.5 rounded-full bg-[#F2EADB] overflow-hidden" aria-hidden>
                      <div className="h-full bg-[#C44A20]" style={{ width: `${pct}%` }} />
                    </div>
                    <div className="text-[11px] text-[#5C6370]">وقفت عند {formatClock(pos)}</div>
                  </div>
                )}
                <LectureStatus lecture={l} onChanged={load} />
                <Link
                  href={`/lectures/${l.id}`}
                  className="tactile-btn tactile-btn-primary min-h-[44px] rounded-xl px-4 text-sm font-extrabold inline-flex items-center justify-center gap-1.5 w-full sm:w-auto"
                >
                  <Headphones className="w-4 h-4" />
                  <span>{pos > 5 ? "كمّل السماع" : "اسمع"}</span>
                  <ChevronLeft className="w-4 h-4" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </AppShell>
  );
}

export default function LecturesPage() {
  return (
    <Suspense fallback={null}>
      <LecturesLibrary />
    </Suspense>
  );
}
