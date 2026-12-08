"use client";

import React from "react";
import type { FoundationArt as FoundationArtData } from "@/lib/foundation";

/** Unit artwork picture with its Arabic alt text (decorative next to the unit title). */
export function FoundationArt({
  art,
  className,
}: {
  art: FoundationArtData;
  className?: string;
}) {
  return (
    // Plain img: local static SVG, no next/image optimization needed.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={art.src}
      alt={art.altAr}
      loading="lazy"
      className={className ?? "w-full h-auto rounded-2xl border border-[#E4D9C8]"}
    />
  );
}
