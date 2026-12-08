import React from "react";
import { PageSkeleton } from "@/components/PageSkeleton";

/** Skeleton while this route loads (phase 4) — no more blank flash. */
export default function Loading() {
  return <PageSkeleton />;
}
