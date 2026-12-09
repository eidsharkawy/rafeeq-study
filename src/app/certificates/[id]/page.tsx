"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowRight, Printer, Award } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { RafiqFace } from "@/components/learn/RafiqFace";
import {
  certificateLines,
  type IssuedCertificate,
} from "@/lib/certificates-core";

/**
 * شهادة واحدة بعرض الصفحة (landscape) للطباعة أو الحفظ PDF من المتصفح —
 * العربي بيترسم صح RTL بخطوط التطبيق، وده نفس نمط أوراق العمل وطباعة
 * الاختبارات. زر الطباعة بيختفي من الورقة نفسها.
 */
export default function CertificatePrintPage() {
  const { id } = useParams<{ id: string }>();
  const [cert, setCert] = useState<IssuedCertificate | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    fetch(`/api/certificates/${encodeURIComponent(id)}`, { cache: "no-store" })
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || "الشهادة غير موجودة");
        return j;
      })
      .then((j) => alive && setCert(j.certificate))
      .catch((e) => alive && setError(e instanceof Error ? e.message : "تعذر التحميل"))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [id]);

  if (loading) {
    return (
      <AppShell>
        <div className="h-96 rounded-3xl bg-[#F2EADB] animate-pulse" />
      </AppShell>
    );
  }
  if (error || !cert) {
    return (
      <AppShell>
        <div className="max-w-xl mx-auto tactile-card rounded-3xl p-8 text-center space-y-4">
          <div className="font-bold text-lg text-[#1F242B]">{error || "الشهادة غير موجودة"}</div>
          <Link
            href="/certificates"
            className="tactile-btn tactile-btn-primary px-5 py-2.5 rounded-xl text-sm font-bold inline-flex items-center gap-2"
          >
            <Award className="w-4 h-4" aria-hidden="true" /> شهاداتي
          </Link>
        </div>
      </AppShell>
    );
  }

  const lines = certificateLines(cert);
  return (
    <AppShell>
      <div className="space-y-5">
        <div className="no-print tactile-card rounded-3xl p-5 flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/certificates"
            className="tactile-btn tactile-btn-soft px-3.5 py-2 rounded-xl text-sm font-bold inline-flex items-center gap-1.5"
          >
            <ArrowRight className="w-4 h-4" /> رجوع للشهادات
          </Link>
          <button
            type="button"
            onClick={() => window.print()}
            className="tactile-btn tactile-btn-primary min-h-[48px] px-5 rounded-2xl text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer"
            data-testid="certificate-print-button"
          >
            <Printer className="w-4 h-4" /> اطبع / احفظ PDF
          </button>
          <p className="w-full text-xs font-bold text-[#5C6370]">
            من نافذة الطباعة اختار الطابعة أو «حفظ بتنسيق PDF» — الشهادة بتتطبع بعرض الصفحة (A4
            landscape).
          </p>
        </div>

        <div
          className="certificate-sheet bg-[#FFFDF9] text-center shadow-sm"
          data-testid="certificate-sheet"
          dir="rtl"
        >
          <div className="certificate-inner">
            <div className="flex items-center justify-center gap-3">
              <RafiqFace mood="happy" feedback={false} showChild={false} className="w-16 h-16 sm:w-20 sm:h-20" />
              <div className="text-start">
                <div className="text-sm font-extrabold text-[#146B5E]">{lines.brand}</div>
                <div className="text-xs font-bold text-[#5C6370] tracking-wide">{lines.heading}</div>
              </div>
              <div className="text-5xl sm:text-6xl" aria-hidden>
                {cert.emoji}
              </div>
            </div>

            <h1 className="certificate-title font-extrabold text-[#C44A20]">{lines.title}</h1>
            <p className="text-base sm:text-lg text-[#5C6370] font-bold">{lines.intro}</p>
            <div className="certificate-name font-extrabold text-[#1F242B]">{lines.childName}</div>
            {lines.gradeLevel ? (
              <div className="text-sm sm:text-base font-bold text-[#5C6370]">{lines.gradeLevel}</div>
            ) : null}
            <p className="text-base sm:text-lg text-[#1F242B] font-bold leading-relaxed max-w-2xl mx-auto">
              {lines.detail}
            </p>

            <div className="certificate-footer">
              <div className="text-sm font-bold text-[#5C6370]">
                <div className="text-[#1F242B] font-extrabold">{lines.dateLabel}</div>
                <div>تاريخ الإنجاز</div>
              </div>
              <div className="text-sm font-bold text-[#5C6370]">
                <div className="certificate-signature" aria-hidden />
                <div>{lines.signatureLabel}</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
