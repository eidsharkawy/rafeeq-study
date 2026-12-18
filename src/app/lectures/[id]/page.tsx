"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  Bookmark,
  BookmarkPlus,
  ChevronRight,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Search,
  Sparkles,
  Star,
  Trash2,
  X,
  ArrowRight,
  FileText,
  Save,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { LectureStatus } from "@/components/LectureStatus";
import { RetryCard } from "@/components/RetryCard";
import {
  formatClock,
  isLectureWorking,
  LECTURE_SPEEDS,
  type LectureBookmarkDto,
  type LectureSegmentDto,
  type PublicLecture,
} from "@/lib/lecture-client";

interface Detail {
  lecture: PublicLecture;
  segments: LectureSegmentDto[];
  bookmarks: LectureBookmarkDto[];
  canManage: boolean;
  canGenerate?: boolean;
  canDelete: boolean;
}

/** Playback speed lives in localStorage (an external store): read it with
 *  useSyncExternalStore; the server snapshot (1) matches the old initial
 *  state, and changeSpeed writes + notifies subscribers. */
function subscribeLectureSpeed(callback: () => void): () => void {
  window.addEventListener("rafeeq-lecture-speed-change", callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener("rafeeq-lecture-speed-change", callback);
    window.removeEventListener("storage", callback);
  };
}
function getLectureSpeedSnapshot(): number {
  try {
    const s = Number(localStorage.getItem("rafeeq-lecture-speed"));
    if (LECTURE_SPEEDS.includes(s)) return s;
  } catch {
    // ignore
  }
  return 1;
}

function escapeRegExp(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function Highlighted({ text, query }: { text: string; query: string }) {
  if (!query) return <>{text}</>;
  const parts = text.split(new RegExp(`(${escapeRegExp(query)})`, "gi"));
  return (
    <>
      {parts.map((p, i) =>
        p.toLowerCase() === query.toLowerCase() ? (
          <mark key={i} className="bg-[#E0A526]/40 text-inherit rounded px-0.5">
            {p}
          </mark>
        ) : (
          <React.Fragment key={i}>{p}</React.Fragment>
        )
      )}
    </>
  );
}

export default function LecturePlayerPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const router = useRouter();
  const audioRef = useRef<HTMLAudioElement>(null);
  const [data, setData] = useState<Detail | null>(null);
  const [failed, setFailed] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const speed = useSyncExternalStore(subscribeLectureSpeed, getLectureSpeedSnapshot, () => 1);
  const [resumedFrom, setResumedFrom] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [follow, setFollow] = useState(true);
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteText, setNoteText] = useState("");
  const [noteAt, setNoteAt] = useState(0);
  const [toast, setToast] = useState("");
  const [genBusy, setGenBusy] = useState(false);
  const lastSaved = useRef(0);
  const resumeApplied = useRef(false);
  const segRefs = useRef<Map<number, HTMLLIElement>>(new Map());

  type LoadOutcome =
    | { kind: "notfound" }
    | { kind: "unauthorized" }
    | { kind: "failed" }
    | { kind: "ok"; detail: Detail };

  const fetchLecture = useCallback(
    (light = false): Promise<LoadOutcome> =>
      fetch(`/api/lectures/${id}${light ? "?light=1" : ""}`, { cache: "no-store" })
        .then(async (r): Promise<LoadOutcome> => {
          if (r.status === 404 || r.status === 403) return { kind: "notfound" };
          if (r.status === 401) return { kind: "unauthorized" };
          if (!r.ok) throw new Error();
          const j = await r.json();
          return { kind: "ok", detail: j as Detail };
        })
        .catch((): LoadOutcome => ({ kind: "failed" })),
    [id]
  );

  const applyLecture = useCallback(
    (light: boolean, outcome: LoadOutcome) => {
      if (outcome.kind === "notfound") {
        setNotFound(true);
        return;
      }
      if (outcome.kind === "unauthorized") {
        router.push("/login");
        return;
      }
      if (outcome.kind === "failed") {
        setFailed(true);
        return;
      }
      const j = outcome.detail;
      setData((prev) =>
        light && prev
          ? { ...prev, lecture: j.lecture, canManage: j.canManage, canGenerate: Boolean(j.canGenerate), canDelete: Boolean(j.canDelete ?? j.lecture?.can_delete) }
          : j
      );
    },
    [router]
  );

  const load = useCallback(
    (light = false) => {
      setFailed(false);
      return fetchLecture(light).then((outcome) => {
        applyLecture(light, outcome);
        return outcome.kind === "ok" ? outcome.detail : undefined;
      });
    },
    [fetchLecture, applyLecture]
  );

  const [prevLoadKey, setPrevLoadKey] = useState(id);
  if (prevLoadKey !== id) {
    setPrevLoadKey(id);
    setFailed(false);
  }

  useEffect(() => {
    let cancelled = false;
    fetchLecture().then((outcome) => {
      if (!cancelled) applyLecture(false, outcome);
    });
    return () => {
      cancelled = true;
    };
  }, [fetchLecture, applyLecture]);

  // Poll while transcribing; reload transcript when new chunks land.
  const lecture = data?.lecture;
  const working = lecture ? isLectureWorking(lecture) : false;
  const chunksDone = lecture?.chunks_done ?? 0;
  const prevChunks = useRef(chunksDone);
  useEffect(() => {
    if (!working) return;
    const t = setInterval(() => void load(true), 4000);
    return () => clearInterval(t);
  }, [working, load]);
  useEffect(() => {
    if (chunksDone !== prevChunks.current) {
      prevChunks.current = chunksDone;
      void load();
    }
  }, [chunksDone, load]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = speed;
  }, [speed, data?.lecture.stream_url]);

  const savePosition = useCallback(
    (pos: number, keepalive = false) => {
      if (!Number.isFinite(pos) || pos < 0) return;
      lastSaved.current = Date.now();
      void fetch(`/api/lectures/${id}/progress`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ position: pos }),
        keepalive,
      }).catch(() => {});
    },
    [id]
  );

  useEffect(() => {
    const onHide = () => {
      const a = audioRef.current;
      if (a && a.currentTime > 0) savePosition(a.currentTime, true);
    };
    window.addEventListener("pagehide", onHide);
    return () => {
      window.removeEventListener("pagehide", onHide);
      onHide();
    };
  }, [savePosition]);

  const onLoadedMeta = () => {
    const a = audioRef.current;
    if (!a) return;
    setDuration(Number.isFinite(a.duration) ? a.duration : data?.lecture.duration_sec || 0);
    a.playbackRate = speed;
    const saved = data?.lecture.position_sec || 0;
    if (!resumeApplied.current) {
      resumeApplied.current = true;
      const d = Number.isFinite(a.duration) ? a.duration : data?.lecture.duration_sec || 0;
      if (saved > 5 && (!d || saved < d - 5)) {
        a.currentTime = saved;
        setCurrent(saved);
        setResumedFrom(saved);
      }
    }
  };

  const onTime = () => {
    const a = audioRef.current;
    if (!a) return;
    setCurrent(a.currentTime);
    if (!a.paused && Date.now() - lastSaved.current > 10000) savePosition(a.currentTime);
  };

  const seek = (t: number, autoplay = false) => {
    const a = audioRef.current;
    if (!a) return;
    const d = duration || data?.lecture.duration_sec || 0;
    const target = Math.max(0, d ? Math.min(t, d - 0.5) : t);
    a.currentTime = target;
    setCurrent(target);
    if (autoplay && a.paused) void a.play().catch(() => {});
  };

  const togglePlay = () => {
    const a = audioRef.current;
    if (!a) return;
    if (a.paused) void a.play().catch(() => {});
    else a.pause();
  };

  const changeSpeed = (s: number) => {
    try {
      localStorage.setItem("rafeeq-lecture-speed", String(s));
      window.dispatchEvent(new Event("rafeeq-lecture-speed-change"));
    } catch {
      // ignore
    }
  };

  const toggleFav = async () => {
    if (!data) return;
    const next = !data.lecture.favorite;
    setData({ ...data, lecture: { ...data.lecture, favorite: next } });
    await fetch(`/api/lectures/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ favorite: next }),
    }).catch(() => {});
  };

  const openNote = () => {
    setNoteAt(audioRef.current?.currentTime || current);
    setNoteText("");
    setNoteOpen(true);
  };

  const saveBookmark = async () => {
    const res = await fetch(`/api/lectures/${id}/bookmarks`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ position: noteAt, note: noteText }),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) {
      setToast(j.error || "تعذر الحفظ");
      return;
    }
    setNoteOpen(false);
    setData((prev) =>
      prev
        ? { ...prev, bookmarks: [...prev.bookmarks, j.bookmark].sort((a, b) => a.position_sec - b.position_sec) }
        : prev
    );
    setToast("اتحفظت اللحظة ⭐");
  };

  const removeBookmark = async (bm: LectureBookmarkDto) => {
    setData((prev) => (prev ? { ...prev, bookmarks: prev.bookmarks.filter((b) => b.id !== bm.id) } : prev));
    await fetch(`/api/lectures/${id}/bookmarks?bookmarkId=${encodeURIComponent(bm.id)}`, { method: "DELETE" }).catch(
      () => {}
    );
  };

  const generate = async () => {
    setGenBusy(true);
    try {
      const res = await fetch(`/api/lectures/${id}/generate`, { method: "POST" });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || "تعذر التوليد");
      setToast(`اتضاف ${j.cards} بطاقة و${j.questions} سؤال للمادة ✨`);
    } catch (e) {
      setToast(e instanceof Error ? e.message : "تعذر التوليد");
    } finally {
      setGenBusy(false);
    }
  };

  const remove = async () => {
    if (!window.confirm("متأكد إنك عايز تحذف المحاضرة والتفريغ بتاعها؟")) return;
    const res = await fetch(`/api/lectures/${id}`, { method: "DELETE" });
    if (res.ok) router.push("/lectures");
    else setToast("تعذر الحذف");
  };

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const segments = useMemo(() => data?.segments ?? [], [data?.segments]);
  const q = query.trim();
  const matches = useMemo(
    () => (q ? segments.filter((s) => s.text.toLowerCase().includes(q.toLowerCase())) : segments),
    [segments, q]
  );
  const activeStart = useMemo(() => {
    let a = -1;
    for (const s of segments) {
      if (s.start <= current + 0.25) a = s.start;
      else break;
    }
    return a;
  }, [segments, current]);

  useEffect(() => {
    if (!follow || !playing || q || activeStart < 0) return;
    const el = segRefs.current.get(activeStart);
    el?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [activeStart, follow, playing, q]);

  if (notFound) {
    return (
      <AppShell>
        <div className="tactile-card rounded-3xl p-6 text-center space-y-3">
          <p className="font-bold text-[#1F242B]">المحاضرة دي مش موجودة أو مش متاحة للحساب ده.</p>
          <Link href="/lectures" className="text-[#C44A20] font-bold inline-flex items-center gap-2 min-h-[44px]">
            <ArrowRight className="w-4 h-4" aria-hidden="true" /> رجوع للمكتبة
          </Link>
        </div>
      </AppShell>
    );
  }
  if (failed && !data) {
    return (
      <AppShell>
        <RetryCard title="المحاضرة" onRetry={() => void load()} />
      </AppShell>
    );
  }
  if (!data || !lecture) {
    return (
      <AppShell>
        <div className="h-40 rounded-3xl bg-[#F2EADB] animate-pulse mb-4" />
        <div className="h-72 rounded-3xl bg-[#F2EADB] animate-pulse" />
      </AppShell>
    );
  }

  const totalDur = duration || lecture.duration_sec || 0;

  return (
    <AppShell>
      <div className="mb-3">
        <Link
          href="/lectures"
          className="min-h-[44px] inline-flex items-center gap-1 text-sm font-bold text-[#5C6370] hover:text-[#C44A20]"
        >
          <ChevronRight className="w-4 h-4" />
          <span>المحاضرات الصوتية</span>
        </Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] gap-5 items-start">
        {/* Player column */}
        <div className="space-y-4 lg:sticky lg:top-24">
          <section className="tactile-card rounded-3xl p-4 sm:p-5 space-y-4" aria-label="مشغل المحاضرة">
            <div className="flex items-start gap-2">
              <div className="flex-1 min-w-0">
                <h1 className="text-lg sm:text-xl font-extrabold text-[#1F242B] leading-snug">{lecture.title}</h1>
                <p className="text-xs text-[#5C6370] mt-1">
                  {[lecture.parent_folder_name, lecture.folder_name].filter(Boolean).join(" / ")}
                </p>
              </div>
              <button
                type="button"
                onClick={toggleFav}
                aria-pressed={lecture.favorite}
                aria-label={lecture.favorite ? "شيل من المفضلة" : "ضيف للمفضلة"}
                className="shrink-0 w-11 h-11 rounded-xl inline-flex items-center justify-center hover:bg-[#F2EADB] cursor-pointer"
              >
                <Star className={`w-6 h-6 ${lecture.favorite ? "fill-[#E0A526] text-[#E0A526]" : "text-[#5C6370]"}`} />
              </button>
            </div>

            <audio
              ref={audioRef}
              src={lecture.stream_url}
              preload="metadata"
              onLoadedMetadata={onLoadedMeta}
              onTimeUpdate={onTime}
              onPlay={() => setPlaying(true)}
              onPause={() => {
                setPlaying(false);
                if (audioRef.current) savePosition(audioRef.current.currentTime);
              }}
              onEnded={() => setPlaying(false)}
              className="hidden"
            />

            {resumedFrom !== null && (
              <div className="rounded-xl bg-[#146B5E]/10 text-[#115c51] px-3 py-2 text-xs font-bold flex items-center justify-between gap-2">
                <span>هتكمّل من {formatClock(resumedFrom)}</span>
                <button
                  type="button"
                  onClick={() => {
                    seek(0);
                    setResumedFrom(null);
                  }}
                  className="min-h-[44px] px-2 underline cursor-pointer inline-flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" /> ابدأ من الأول
                </button>
              </div>
            )}

            <div dir="ltr" className="space-y-1">
              <input
                type="range"
                min={0}
                max={Math.max(1, totalDur)}
                step={1}
                value={Math.min(current, totalDur || current)}
                onChange={(e) => seek(Number(e.target.value))}
                aria-label="مكان التشغيل"
                className="w-full h-11 accent-[#C44A20] cursor-pointer"
              />
              <div className="flex justify-between text-xs font-bold text-[#5C6370] tabular-nums">
                <span>{formatClock(current)}</span>
                <span>{totalDur ? formatClock(totalDur) : "--:--"}</span>
              </div>
            </div>

            <div dir="ltr" className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => seek(current - 15)}
                aria-label="رجوع 15 ثانية"
                className="tactile-btn tactile-btn-soft w-14 h-14 rounded-2xl inline-flex flex-col items-center justify-center cursor-pointer"
              >
                <RotateCcw className="w-5 h-5" />
                <span className="text-[10px] font-extrabold">15</span>
              </button>
              <button
                type="button"
                onClick={togglePlay}
                aria-label={playing ? "إيقاف مؤقت" : "تشغيل"}
                className="tactile-btn tactile-btn-primary w-16 h-16 rounded-full inline-flex items-center justify-center cursor-pointer"
              >
                {playing ? <Pause className="w-7 h-7" /> : <Play className="w-7 h-7 translate-x-0.5" />}
              </button>
              <button
                type="button"
                onClick={() => seek(current + 15)}
                aria-label="تقديم 15 ثانية"
                className="tactile-btn tactile-btn-soft w-14 h-14 rounded-2xl inline-flex flex-col items-center justify-center cursor-pointer"
              >
                <RotateCw className="w-5 h-5" />
                <span className="text-[10px] font-extrabold">15</span>
              </button>
            </div>

            <div role="group" aria-label="سرعة التشغيل" dir="ltr" className="grid grid-cols-6 gap-1 bg-[#F2EADB] p-1 rounded-xl">
              {LECTURE_SPEEDS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => changeSpeed(s)}
                  aria-pressed={speed === s}
                  className={`min-h-[44px] rounded-lg text-xs font-extrabold tabular-nums cursor-pointer ${
                    speed === s ? "bg-[#1F242B] text-[#FFFDF9]" : "text-[#1F242B] hover:bg-[#FFFDF9]"
                  }`}
                >
                  {s}x
                </button>
              ))}
            </div>

            {noteOpen ? (
              <div className="rounded-2xl border border-[#E4D9C8] bg-[#FAF6EE] p-3 space-y-2">
                <div className="text-xs font-bold text-[#1F242B]">علامة عند {formatClock(noteAt)}</div>
                <input
                  type="text"
                  value={noteText}
                  onChange={(e) => setNoteText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void saveBookmark();
                  }}
                  maxLength={500}
                  autoFocus
                  placeholder="ملاحظة (اختياري): مثلاً تعريف مهم للامتحان"
                  className="w-full min-h-[44px] rounded-xl border border-[#E4D9C8] bg-[#FFFDF9] px-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#C44A20]/40"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => void saveBookmark()}
                    className="tactile-btn tactile-btn-primary flex-1 min-h-[44px] rounded-xl text-sm font-extrabold cursor-pointer inline-flex items-center justify-center gap-2"
                  >
                    <Save className="w-4 h-4" aria-hidden="true" /> احفظ
                  </button>
                  <button
                    type="button"
                    onClick={() => setNoteOpen(false)}
                    className="tactile-btn tactile-btn-soft min-h-[44px] px-4 rounded-xl text-sm font-bold cursor-pointer inline-flex items-center gap-2"
                  >
                    <X className="w-4 h-4" aria-hidden="true" /> إلغاء
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={openNote}
                className="tactile-btn tactile-btn-soft w-full min-h-[48px] rounded-xl text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <BookmarkPlus className="w-4 h-4 text-[#C44A20]" />
                <span>احفظ اللحظة دي</span>
              </button>
            )}

            <LectureStatus lecture={lecture} onChanged={() => void load()} />
          </section>

          <section className="tactile-card rounded-3xl p-4 sm:p-5" aria-labelledby="bm-title">
            <h2 id="bm-title" className="font-extrabold text-[#1F242B] flex items-center gap-2 mb-2">
              <Bookmark className="w-4 h-4 text-[#C44A20]" />
              <span>اللحظات المحفوظة</span>
              {data.bookmarks.length > 0 && <span className="text-xs text-[#5C6370]">({data.bookmarks.length})</span>}
            </h2>
            {data.bookmarks.length === 0 ? (
              <p className="text-xs text-[#5C6370]">دوس «احفظ اللحظة دي» وإنت بتسمع عشان ترجع للجزء المهم بسرعة.</p>
            ) : (
              <ul className="space-y-1.5">
                {data.bookmarks.map((b) => (
                  <li key={b.id} className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => seek(b.position_sec, true)}
                      className="flex-1 min-h-[44px] text-start rounded-xl px-2 hover:bg-[#F2EADB] flex items-center gap-2 cursor-pointer"
                    >
                      <span dir="ltr" className="shrink-0 text-xs font-extrabold text-[#C44A20] tabular-nums">
                        {formatClock(b.position_sec)}
                      </span>
                      <span className="text-sm text-[#1F242B] truncate">{b.note || "لحظة مهمة"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void removeBookmark(b)}
                      aria-label="احذف العلامة"
                      className="shrink-0 w-11 h-11 rounded-xl inline-flex items-center justify-center text-[#5C6370] hover:text-[#C93B3B] hover:bg-[#C93B3B]/10 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {(data.canManage || data.canGenerate || data.canDelete) && (
            <section className="tactile-card rounded-3xl p-4 sm:p-5 space-y-2">
              {(data.canManage || data.canGenerate) && (
                <>
                  <h2 className="font-extrabold text-[#1F242B] text-sm flex items-center gap-2"><Sparkles className="w-4 h-4 text-[#7A4FB5]" aria-hidden="true" /> توليد بالذكاء الاصطناعي</h2>
                  {lecture.status === "done" && (
                    <button
                      type="button"
                      onClick={generate}
                      disabled={genBusy}
                      className="tactile-btn tactile-btn-teal w-full min-h-[44px] rounded-xl text-sm font-extrabold inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                    >
                      {genBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                      <span>{genBusy ? "جاري التوليد..." : "ولّد بطاقات وأسئلة من المحاضرة"}</span>
                    </button>
                  )}
                  <p className="text-xs text-[#5C6370]">
                    التفريغ محفوظ كمصدر في المادة، فتقدر تولّد منه بطاقات وأسئلة للمذاكرة.
                  </p>
                </>
              )}
              {data.canDelete && (
                <button
                  type="button"
                  onClick={remove}
                  className="w-full min-h-[44px] rounded-xl text-sm font-bold text-[#C93B3B] hover:bg-[#C93B3B]/10 inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>حذف المحاضرة</span>
                </button>
              )}
            </section>
          )}
        </div>

        {/* Transcript column */}
        <section className="tactile-card rounded-3xl p-4 sm:p-5 mb-8" aria-labelledby="tr-title">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h2 id="tr-title" className="text-lg font-extrabold text-[#1F242B] flex items-center gap-2"><FileText className="w-5 h-5 text-[#C44A20]" aria-hidden="true" /> التفريغ</h2>
            <label className="inline-flex items-center gap-2 text-xs font-bold text-[#5C6370] min-h-[44px] cursor-pointer">
              <input
                type="checkbox"
                checked={follow}
                onChange={(e) => setFollow(e.target.checked)}
                className="w-4 h-4 accent-[#C44A20]"
              />
              <span>تابع مع الصوت</span>
            </label>
          </div>
          <label className="relative block mb-3">
            <span className="sr-only">ابحث في التفريغ</span>
            <Search className="w-4 h-4 text-[#5C6370] absolute top-1/2 -translate-y-1/2 right-3" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ابحث في كلام المحاضرة (عربي أو English)"
              className="w-full min-h-[44px] rounded-xl border border-[#E4D9C8] bg-[#FFFDF9] pr-9 pl-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#C44A20]/40"
            />
          </label>
          {q && (
            <p className="text-xs font-bold text-[#5C6370] mb-2" aria-live="polite">
              {matches.length > 0 ? `${matches.length} نتيجة` : "مفيش نتايج"}
            </p>
          )}
          {segments.length === 0 ? (
            <p className="text-sm text-[#5C6370] py-6 text-center">
              {working ? "التفريغ شغال… أول جزء هيظهر هنا أول ما يخلص." : "لسه مفيش تفريغ للمحاضرة دي."}
            </p>
          ) : (
            <ol className="space-y-1 max-h-none lg:max-h-[calc(100dvh-14rem)] lg:overflow-y-auto lg:pl-1">
              {matches.map((s) => {
                const active = s.start === activeStart;
                return (
                  <li
                    key={s.start}
                    ref={(el) => {
                      if (el) segRefs.current.set(s.start, el);
                      else segRefs.current.delete(s.start);
                    }}
                    className={`rounded-xl px-2 py-2 flex gap-3 ${active ? "bg-[#C44A20]/10" : ""}`}
                  >
                    <button
                      type="button"
                      onClick={() => seek(s.start, true)}
                      dir="ltr"
                      aria-label={`شغّل من ${formatClock(s.start)}`}
                      className="shrink-0 min-h-[44px] min-w-[56px] rounded-lg px-1.5 text-xs font-extrabold tabular-nums text-[#C44A20] hover:bg-[#C44A20]/10 cursor-pointer self-start"
                    >
                      {formatClock(s.start)}
                    </button>
                    <p className="text-[15px] leading-8 text-[#1F242B] pt-1.5" dir="auto">
                      <Highlighted text={s.text} query={q} />
                    </p>
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      </div>

      {toast && (
        <div
          role="status"
          className="fixed bottom-24 xl:bottom-6 inset-x-4 sm:inset-x-auto sm:left-6 z-50 rounded-2xl bg-[#1F242B] text-[#FFFDF9] px-4 py-3 text-sm font-bold shadow-lg"
        >
          {toast}
        </div>
      )}
    </AppShell>
  );
}
