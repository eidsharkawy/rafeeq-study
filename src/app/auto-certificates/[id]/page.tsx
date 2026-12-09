"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowRight, Printer, Share2, Award } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { RafiqFace } from "@/components/learn/RafiqFace";
import { formatCertificateDate } from "@/lib/certificates-core";
import { certificateShareText } from "@/lib/auto-certificates-core";
import type { AutoCertificate } from "@/lib/auto-certificates";

/**
 * شهادة هدف تلقائية (idea 4) بعرض الصفحة للطباعة أو الحفظ PDF من المتصفح
 * (نفس ورقة الشهادات الحالية A4 landscape، العربي RTL بخطوط التطبيق)،
 * مع زر مشاركة. الشهادات القديمة (وحدة/جدول/شارة) بتتطبع من /certificates.
 */
export default function AutoCertificatePrintPage() {
  const { id } = useParams<{ id: string }>();
  const [cert, setCert] = useState<AutoCertificate | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let alive = true;
    fetch(`/api/auto-certificates/${encodeURIComponent(id)}`, { cache: "no-store" })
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
          <Link href="/certificates" className="tactile-btn tactile-btn-primary px-5 py-2.5 rounded-xl text-sm font-bold inline-flex items-center gap-2">
            <Award className="w-4 h-4" aria-hidden="true" /> شهاداتي
          </Link>
        </div>
      </AppShell>
    );
  }

  const share = async () => {
    const url = window.location.href;
    const text = certificateShareText(cert.childName, cert.title);
    if (navigator.share) {
      await navigator.share({ title: cert.title, text, url }).catch(() => {});
      return;
    }
    await navigator.clipboard?.writeText(`${text}\n${url}`).catch(() => {});
    setCopied(true);
  };

  return (
    <AppShell>
      <div className="space-y-5">
        <div className="no-print tactile-card rounded-3xl p-5 flex flex-wrap items-center justify-between gap-3">
          <Link href="/certificates" className="tactile-btn tactile-btn-soft px-3.5 py-2 rounded-xl text-sm font-bold inline-flex items-center gap-1.5">
            <ArrowRight className="w-4 h-4" /> رجوع للشهادات
          </Link>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={share}
              className="tactile-btn tactile-btn-soft min-h-[48px] px-4 rounded-2xl text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer"
              data-testid="auto-certificate-share-button"
            >
              <Share2 className="w-4 h-4" /> {copied ? "اتنسخ الرابط" : "شارك"}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="tactile-btn tactile-btn-primary min-h-[48px] px-5 rounded-2xl text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer"
              data-testid="auto-certificate-print-button"
            >
              <Printer className="w-4 h-4" /> اطبع / احفظ PDF
            </button>
          </div>
          <p className="w-full text-xs font-bold text-[#5C6370]">
            الشهادة دي اتعملت تلقائيًا أول ما الهدف اتحقق. من نافذة الطباعة اختار الطابعة أو «حفظ
            بتنسيق PDF» (A4 landscape). رابط المشاركة بيفتح بس بعد تسجيل دخول ولي الأمر أو الطفل.
          </p>
        </div>

        <div className="certificate-sheet bg-[#FFFDF9] text-center shadow-sm" data-testid="auto-certificate-sheet" dir="rtl">
          <div className="certificate-inner">
            <div className="flex items-center justify-center gap-3">
              <RafiqFace mood="happy" feedback={false} showChild={false} className="w-16 h-16 sm:w-20 sm:h-20" />
              <div className="text-start">
                <div className="text-sm font-extrabold text-[#146B5E]">رفيق المذاكرة</div>
                <div className="text-xs font-bold text-[#5C6370] tracking-wide">شهادة تقدير</div>
              </div>
              <div className="text-5xl sm:text-6xl" aria-hidden>
                {cert.emoji}
              </div>
            </div>

            <h1 className="certificate-title font-extrabold text-[#C44A20]">{cert.title}</h1>
            <p className="text-base sm:text-lg text-[#5C6370] font-bold">تشهد «رفيق المذاكرة» بأن البطل/البطلة</p>
            <div className="certificate-name font-extrabold text-[#1F242B]">{cert.childName}</div>
            {cert.gradeLevel ? (
              <div className="text-sm sm:text-base font-bold text-[#5C6370]">{cert.gradeLevel}</div>
            ) : null}
            <p className="text-base sm:text-lg text-[#1F242B] font-bold leading-relaxed max-w-2xl mx-auto">{cert.detail}</p>

            <div className="certificate-footer">
              <div className="text-sm font-bold text-[#5C6370]">
                <div className="text-[#1F242B] font-extrabold">{formatCertificateDate(cert.earnedAt)}</div>
                <div>تاريخ الإنجاز</div>
              </div>
              <div className="text-sm font-bold text-[#5C6370]">
                <div className="certificate-signature" aria-hidden />
                <div>توقيع ولي الأمر</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
