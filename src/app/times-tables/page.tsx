"use client";

import React from "react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { TimesHub, useTimesEligible } from "@/components/times/TimesHub";
import { useApp } from "@/components/AppProvider";

export default function TimesTablesPage() {
  const eligible = useTimesEligible();
  const { authLoaded, childrenList } = useApp();
  return (
    <AppShell>
      <div className="mb-4">
        <Link href="/" className="text-sm font-bold text-[#2457A7] inline-flex items-center min-h-[44px] px-2 -mx-2">← الرئيسية</Link>
      </div>
      {eligible ? (
        <TimesHub />
      ) : authLoaded && childrenList.length > 0 ? (
        <div className="tactile-card rounded-3xl p-6 text-center font-bold text-[#5C6370]">جدول الضرب متاح لطلاب الابتدائي والإعدادي بس.</div>
      ) : null}
    </AppShell>
  );
}
