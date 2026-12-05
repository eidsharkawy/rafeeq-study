import React, { Suspense } from "react";
import { AppShell } from "@/components/AppShell";
import { KgHandwritingStudio } from "@/components/kg/KgHandwritingStudio";

export default function KgWritePage() {
  return (
    <AppShell>
      <Suspense
        fallback={
          <div className="tactile-card rounded-3xl p-8 text-center text-base font-extrabold text-[#5C6370]">
            جاري تجهيز سبورة الكتابة... ✍️
          </div>
        }
      >
        <KgHandwritingStudio />
      </Suspense>
    </AppShell>
  );
}
