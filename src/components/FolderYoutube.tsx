"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, Link2, Loader2, RefreshCw, Trash2, Youtube } from "lucide-react";

interface PublicImport {
  id: string;
  url: string;
  title: string;
  status: "queued" | "working" | "done" | "error";
  stage: string;
  method: string;
  error: string;
  can_manage: boolean;
}

/** Add a YouTube link as a text source: captions first, AI transcription when there are none. */
export function FolderYoutube({
  folderId,
  onSourceAdded,
}: {
  folderId: string;
  onSourceAdded: () => Promise<void> | void;
}) {
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [imports, setImports] = useState<PublicImport[]>([]);
  const lastActiveIds = useRef<Set<string>>(new Set());
  const onAdded = useRef(onSourceAdded);
  useEffect(() => {
    onAdded.current = onSourceAdded;
  }, [onSourceAdded]);

  const fetchImports = useCallback(async (): Promise<{ list: PublicImport[]; finished: boolean } | null> => {
    try {
      const res = await fetch(`/api/youtube?folderId=${encodeURIComponent(folderId)}`, { cache: "no-store" });
      if (!res.ok) return null;
      const j = (await res.json()) as { imports: PublicImport[] };
      const list = j.imports || [];
      const activeNow = new Set(list.filter((i) => i.status === "queued" || i.status === "working").map((i) => i.id));
      // An import that was running and is no longer listed has finished: refresh the sources list.
      const finished = [...lastActiveIds.current].some((id) => !list.some((i) => i.id === id));
      lastActiveIds.current = activeNow;
      return { list, finished };
    } catch {
      // keep what we have
      return null;
    }
  }, [folderId]);

  const load = useCallback(async () => {
    const r = await fetchImports();
    if (!r) return;
    setImports(r.list);
    if (r.finished) await onAdded.current();
  }, [fetchImports]);

  useEffect(() => {
    let alive = true;
    fetchImports().then((r) => {
      if (!alive || !r) return;
      setImports(r.list);
      if (r.finished) void onAdded.current();
    });
    return () => {
      alive = false;
    };
  }, [fetchImports]);

  const anyActive = imports.some((i) => i.status === "queued" || i.status === "working");
  useEffect(() => {
    if (!anyActive) return;
    const t = setInterval(() => void load(), 3000);
    return () => clearInterval(t);
  }, [anyActive, load]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/youtube", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ folder_id: folderId, url: url.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "تعذر إضافة الرابط");
      setUrl("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر إضافة الرابط");
    } finally {
      setBusy(false);
    }
  };

  const retry = async (id: string) => {
    setError("");
    const res = await fetch(`/api/youtube/${id}`, { method: "POST" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) setError(data.error || "تعذر إعادة المحاولة");
    await load();
  };

  const dismiss = async (id: string) => {
    setError("");
    const res = await fetch(`/api/youtube/${id}`, { method: "DELETE" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) setError(data.error || "تعذر الحذف");
    await load();
  };

  return (
    <section className="mb-8 tactile-card rounded-3xl p-4 sm:p-5 space-y-3" aria-labelledby={`yt-${folderId}`}>
      <h2 id={`yt-${folderId}`} className="text-lg sm:text-xl font-extrabold text-[#1F242B] flex items-center gap-2">
        <Youtube className="w-5 h-5 text-[#C44A20]" />
        <span>أضف رابط يوتيوب</span>
      </h2>
      <p className="text-xs font-bold text-[#5C6370] leading-relaxed">
        الصق رابط فيديو وهنطلّع النص منه ونحفظه في المصادر، وبعدها تقدر تولّد منه أسئلة وبطاقات.
      </p>
      <form onSubmit={submit} className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Link2 className="w-4 h-4 text-[#5C6370] absolute top-1/2 -translate-y-1/2 right-3 pointer-events-none" />
          <input
            type="url"
            inputMode="url"
            dir="ltr"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://www.youtube.com/watch?v=..."
            aria-label="رابط فيديو يوتيوب"
            className="w-full min-h-[44px] pr-9 pl-3 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] text-sm font-bold text-left"
          />
        </div>
        <button
          type="submit"
          disabled={busy || !url.trim()}
          className="tactile-btn tactile-btn-primary min-h-[44px] px-5 rounded-xl text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
        >
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Youtube className="w-4 h-4" />}
          <span>{busy ? "جاري الإضافة..." : "استخرج النص"}</span>
        </button>
      </form>
      {error && (
        <div role="alert" className="p-3 rounded-2xl bg-[#C93B3B]/10 border border-[#C93B3B]/30 text-xs font-bold text-[#C93B3B]">
          {error}
        </div>
      )}
      {imports.length > 0 && (
        <ul className="space-y-2">
          {imports.map((i) => {
            const working = i.status === "queued" || i.status === "working";
            return (
              <li
                key={i.id}
                className={`rounded-2xl p-3 border text-sm ${
                  working ? "bg-[#2457A7]/5 border-[#2457A7]/25" : "bg-[#C93B3B]/5 border-[#C93B3B]/25"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    {working ? (
                      <Loader2 className="w-4 h-4 animate-spin text-[#2457A7] shrink-0" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-[#C93B3B] shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div dir={i.title ? "auto" : "ltr"} className="font-extrabold text-[#1F242B] truncate text-start">{i.title || i.url}</div>
                      <div className="text-[11px] font-bold text-[#5C6370]">
                        {working
                          ? i.status === "queued"
                            ? "في الانتظار"
                            : i.stage || "جاري المعالجة"
                          : i.error || "حصل خطأ"}
                      </div>
                    </div>
                  </div>
                  {!working && i.can_manage && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void retry(i.id)}
                        className="tactile-btn tactile-btn-soft min-h-[44px] px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>حاول تاني</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void dismiss(i.id)}
                        aria-label="إخفاء"
                        className="min-h-[44px] min-w-[44px] rounded-xl text-[#C93B3B] hover:bg-[#C93B3B]/10 inline-flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
