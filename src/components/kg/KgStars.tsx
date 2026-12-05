"use client";

import React from "react";
import { Star } from "lucide-react";

export function KgStars({
  stars,
  max = 3,
  size = "md",
}: {
  stars: number;
  max?: number;
  size?: "sm" | "md" | "lg";
}) {
  const cls =
    size === "lg" ? "w-8 h-8" : size === "sm" ? "w-4 h-4" : "w-5 h-5";
  return (
    <span className="inline-flex items-center gap-1" aria-label={`${stars} من ${max} نجوم`}>
      {Array.from({ length: max }, (_, i) => {
        const filled = i < stars;
        return (
          <Star
            key={i}
            className={`${cls} transition-transform ${
              filled
                ? "text-[#E6A817] fill-[#E6A817] drop-shadow-sm"
                : "text-[#D8CBB8] fill-[#F2EADB]"
            }`}
          />
        );
      })}
    </span>
  );
}
