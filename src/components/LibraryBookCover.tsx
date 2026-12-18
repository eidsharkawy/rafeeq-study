"use client";

import React, { useEffect, useRef, useState } from "react";
import { BookOpen } from "lucide-react";
import { shortCoverTitle } from "@/lib/library-cover";

export function LibraryBookCover({
  bookId,
  title,
  subjectLabel,
  color,
  single,
}: {
  bookId: string;
  title: string;
  subjectLabel: string;
  color: string;
  single: boolean;
}) {
  const src = `/api/books/${bookId}/page/1?size=thumb`;
  // Load state is tagged with its src: a new src derives back to
  // not-loaded during render instead of being reset inside an effect.
  const [imgState, setImgState] = useState<{ src: string; loaded: boolean; failed: boolean }>({
    src,
    loaded: false,
    failed: false,
  });
  const imgRef = useRef<HTMLImageElement>(null);
  const loaded = imgState.src === src ? imgState.loaded : false;
  const failed = imgState.src === src ? imgState.failed : false;
  const setLoaded = (v: boolean) => setImgState({ src, loaded: v, failed: false });
  const setFailed = (v: boolean) => setImgState({ src, loaded: false, failed: v });

  useEffect(() => {
    const img = imgRef.current;
    if (!img || !img.complete) return;
    if (img.naturalWidth > 0) setImgState({ src, loaded: true, failed: false });
    else setImgState({ src, loaded: false, failed: true });
  }, [src]);

  const label = shortCoverTitle(title, subjectLabel);
  const showSubjectSub = Boolean(subjectLabel) && !label.includes(subjectLabel) && subjectLabel !== "كتب تانية";

  return (
    <div
      data-testid={`library-book-cover-${bookId}`}
      className={`relative overflow-hidden rounded-xl border border-[#E4D9C8] shrink-0 w-[84px] self-stretch min-h-[112px] ${
        single ? "md:w-[120px]" : "md:w-full md:h-[128px] md:min-h-0 md:self-auto"
      }`}
      style={{ backgroundColor: color }}
    >
      {/* Subject-colored retro book-cover fallback (always visible until a real PDF cover loads) */}
      <div
        aria-hidden="true"
        data-testid={`library-book-fallback-${bookId}`}
        className="relative flex h-full w-full flex-col items-center justify-center gap-1.5 px-2.5 py-2 text-center text-white select-none"
      >
        <span className="pointer-events-none absolute inset-y-0 right-0 w-2 bg-black/20" />
        <span className="pointer-events-none absolute inset-y-0 right-2 w-px bg-white/30" />
        <span className="pointer-events-none absolute inset-1.5 rounded-lg border border-white/25" />
        <span className="relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/35 bg-white/20 text-white">
          <BookOpen className="h-4 w-4" aria-hidden="true" />
        </span>
        <span className="relative z-10 line-clamp-2 text-[11px] font-extrabold leading-tight text-white [overflow-wrap:anywhere] drop-shadow-[0_1px_1px_rgba(0,0,0,0.22)]">
          {label}
        </span>
        {showSubjectSub && (
          <span className="relative z-10 rounded-full bg-black/20 px-2 py-0.5 text-[9px] font-bold leading-none text-white/95">
            {subjectLabel}
          </span>
        )}
      </div>

      {!failed && (
        <img
          ref={imgRef}
          src={src}
          alt=""
          loading="lazy"
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          className={`absolute inset-0 z-20 h-full w-full object-cover object-top transition-opacity duration-200 ${
            loaded ? "opacity-100" : "opacity-0"
          }`}
        />
      )}
    </div>
  );
}
