"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ChevronLeft, Headphones, Library, Plus, Star, X } from "lucide-react";
import { LectureStatus } from "./LectureStatus";
import { LectureUploader } from "./LectureUploader";
import { RetryCard } from "./RetryCard";
import { formatDuration, isLectureWorking, type PublicLecture } from "@/lib/lecture-client";

/** Audio lectures of a folder (and its sub-folders) with inline mini players. */
export function FolderLectures({ folderId, canUpload }: { folderId: string; canUpload: boolean }) {
  // Results are tagged with their folderId: a new folder derives back to
  // "loading / not failed" during render instead of load() resetting state.
  const [loaded, setLoaded] = useState<{ folderId: string; lectures: PublicLecture[] } | null>(null);
  const [failedFor, setFailedFor] = useState<string | null>(null);
  const lectures = loaded && loaded.folderId === folderId ? loaded.lectures : null;
  const failed = failedFor === folderId;
  const [showUpload, setShowUpload] = useState(false);

  const fetchLectures = useCallback(async (): Promise<PublicLecture[]> => {
    const r = await fetch(`/api/lectures?folderId=${encodeURIComponent(folderId)}`, { cache: "no-store" });
    if (!r.ok) throw new Error("lectures");
    const j = await r.json();
    return (j.lectures || []) as PublicLecture[];
  }, [folderId]);

  const load = useCallback(() => {
    setFailedFor(null);
    fetchLectures()
      .then((list) => setLoaded({ folderId, lectures: list }))
      .catch(() => setFailedFor(folderId));
  }, [fetchLectures, folderId]);

  useEffect(() => {
    let alive = true;
    fetchLectures()
      .then((list) => {
        if (alive) setLoaded({ folderId, lectures: list });
      })
      .catch(() => {
        if (alive) setFailedFor(folderId);
      });
    return () => {
      alive = false;
    };
  }, [fetchLectures, folderId]);

  const anyWorking = (lectures || []).some(isLectureWorking);
  useEffect(() => {
    if (!anyWorking) return;
    const t = setInterval(load, 4000);
    return () => clearInterval(t);
  }, [anyWorking, load]);

  if (failed) return <RetryCard title="المحاضرات الصوتية" onRetry={load} className="mb-8" />;
  if (lectures === null) return null;
  if (lectures.length === 0 && !canUpload) return null;

  return (
    <section className="mb-8 tactile-card rounded-3xl p-4 sm:p-5 space-y-4" aria-labelledby={`lectures-${folderId}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={`lectures-${folderId}`} className="text-lg sm:text-xl font-extrabold text-[#1F242B] flex items-center gap-2">
          <Headphones className="w-5 h-5 text-[#C44A20]" />
          <span>المحاضرات الصوتية</span>
          {lectures.length > 0 && <span className="text-sm text-[#5C6370] font-bold">({lectures.length})</span>}
        </h2>
        <div className="flex items-center gap-2">
          {canUpload && (
            <button
              type="button"
              onClick={() => setShowUpload((v) => !v)}
              aria-expanded={showUpload}
              className="tactile-btn tactile-btn-soft min-h-[44px] px-3.5 rounded-xl text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {showUpload ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
              <span>{showUpload ? "إغلاق" : "محاضرة صوتية"}</span>
            </button>
          )}
          <Link
            href={`/lectures?folder=${encodeURIComponent(folderId)}`}
            className="tactile-btn tactile-btn-soft min-h-[44px] px-3.5 rounded-xl text-sm font-bold inline-flex items-center gap-1.5"
          >
            <Library className="w-4 h-4" />
            <span>المكتبة</span>
          </Link>
        </div>
      </div>

      {canUpload && showUpload && (
        <LectureUploader
          folderId={folderId}
          onUploaded={() => {
            setShowUpload(false);
            load();
          }}
        />
      )}

      {lectures.length === 0 ? (
        <p className="text-sm text-[#5C6370]">
          لسه مفيش محاضرات هنا. ارفع تسجيل المحاضرة والبرنامج هيفرّغه ويضيفه للمادة.
        </p>
      ) : (
        <ul className="space-y-3">
          {lectures.map((l) => (
            <li key={l.id} className="rounded-2xl border border-[#E4D9C8] bg-[#FFFDF9] p-3 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-extrabold text-[#1F242B] truncate flex items-center gap-1.5">
                    {l.favorite && <Star className="w-4 h-4 fill-[#E0A526] text-[#E0A526] shrink-0" aria-label="مفضلة" />}
                    <span className="truncate">{l.title}</span>
                  </div>
                  <div className="text-xs text-[#5C6370] mt-0.5 flex flex-wrap gap-x-2">
                    {l.folder_id !== folderId && l.folder_name && <span>{l.folder_name}</span>}
                    {l.duration_sec > 0 && <span>{formatDuration(l.duration_sec)}</span>}
                    {l.status === "done" && <span className="text-[#146B5E] font-bold">التفريغ جاهز</span>}
                  </div>
                </div>
                <Link
                  href={`/lectures/${l.id}`}
                  className="shrink-0 min-h-[44px] px-3 rounded-xl text-sm font-bold text-[#C44A20] inline-flex items-center gap-1 hover:bg-[#C44A20]/10"
                >
                  <span>{l.has_transcript ? "افتح مع التفريغ" : "افتح"}</span>
                  <ChevronLeft className="w-4 h-4" />
                </Link>
              </div>
              <audio controls preload="none" src={l.stream_url} className="w-full h-11" aria-label={`تشغيل ${l.title}`} />
              <LectureStatus lecture={l} onChanged={load} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
