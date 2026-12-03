"use client";

import React, { useState } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import {
  isLectureWorking,
  lectureProgressPct,
  lectureStatusText,
  resumeLecture,
  type PublicLecture,
} from "@/lib/lecture-client";

/** Transcription progress / pause notice with a retry button. Renders nothing once done. */
export function LectureStatus({ lecture, onChanged }: { lecture: PublicLecture; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  if (lecture.status === "done") return null;
  const working = isLectureWorking(lecture);
  const pct = lectureProgressPct(lecture);

  const retry = async () => {
    setBusy(true);
    setErr("");
    try {
      await resumeLecture(lecture.id);
      onChanged();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "تعذر الاستكمال");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className={`rounded-xl px-3 py-2 text-xs space-y-1.5 ${
        working ? "bg-[#146B5E]/8 text-[#115c51]" : "bg-[#C44A20]/8 text-[#8F3415]"
      }`}
      role={working ? "status" : "alert"}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-bold inline-flex items-center gap-1.5">
          {working && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
          {lectureStatusText(lecture)}
          {working && lecture.stage && !lecture.queued ? ` — ${lecture.stage}` : ""}
        </span>
        {!working && (
          <button
            type="button"
            onClick={retry}
            disabled={busy}
            className="tactile-btn tactile-btn-primary min-h-[44px] px-4 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
          >
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            <span>استكمال التفريغ</span>
          </button>
        )}
      </div>
      {(working || pct > 0) && (
        <div className="h-1.5 rounded-full bg-[#FFFDF9] overflow-hidden" aria-hidden>
          <div className="h-full bg-[#146B5E] transition-all" style={{ width: `${Math.max(3, pct)}%` }} />
        </div>
      )}
      {!working && lecture.error && <p className="leading-relaxed">{lecture.error}</p>}
      {!working && lecture.chunks_done > 0 && (
        <p>اللي اتفرّغ لحد دلوقتي محفوظ، والاستكمال بيبدأ من الجزء اللي بعده.</p>
      )}
      {err && <p className="font-bold text-[#A12F2F]">{err}</p>}
    </div>
  );
}
