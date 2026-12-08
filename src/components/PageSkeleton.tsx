import React from "react";

/**
 * Skeleton loading screen (phase 4): warm shimmering blocks in the shape
 * of a page instead of a blank screen while a route or the account loads.
 * Server-safe (no hooks) so loading.tsx files can render it directly.
 */
export function PageSkeleton({ label = "جاري التحميل" }: { label?: string }) {
  return (
    <div
      role="status"
      aria-label={label}
      className="max-w-6xl w-full mx-auto px-4 sm:px-6 pt-5 sm:pt-7 pb-10 space-y-5"
    >
      <span className="sr-only">{label}…</span>
      {/* Header strip */}
      <div aria-hidden="true" className="flex items-center justify-between gap-3">
        <div className="skeleton-block h-11 w-40" />
        <div className="flex gap-2">
          <div className="skeleton-block h-11 w-11 !rounded-2xl" />
          <div className="skeleton-block h-11 w-24 !rounded-2xl" />
        </div>
      </div>
      {/* Hero */}
      <div aria-hidden="true" className="skeleton-block h-44 sm:h-52 w-full !rounded-3xl" />
      {/* Cards */}
      <div aria-hidden="true" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="skeleton-block h-36" />
        <div className="skeleton-block h-36" />
        <div className="skeleton-block h-36 hidden lg:block" />
      </div>
      <div aria-hidden="true" className="skeleton-block h-28 w-full" />
      <div aria-hidden="true" className="space-y-3">
        <div className="skeleton-block h-5 w-2/3 !rounded-full" />
        <div className="skeleton-block h-5 w-1/2 !rounded-full" />
      </div>
    </div>
  );
}
