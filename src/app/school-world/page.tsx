"use client";

import React from "react";
import dynamic from "next/dynamic";
import { AppShell } from "@/components/AppShell";

// Lazy-load the school world scene so it stays isolated from the home bundle.
const SchoolWorldScene = dynamic(
  () => import("@/components/SchoolWorldScene").then((m) => m.SchoolWorldScene),
  {
    ssr: false,
    loading: () => (
      <div className="rafiq-world-fit flex-1 min-h-0 flex flex-col gap-2 w-full">
        <div className="h-[44px] rounded-2xl bg-[#F2EADB] animate-pulse shrink-0" />
        <div className="flex-1 min-h-0 rounded-3xl bg-[#F2EADB]/80 animate-pulse" />
      </div>
    ),
  }
);

export default function SchoolWorldPage() {
  return (
    <AppShell>
      <SchoolWorldScene />
    </AppShell>
  );
}
