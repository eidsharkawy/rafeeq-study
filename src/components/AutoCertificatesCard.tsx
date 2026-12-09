"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Award, PartyPopper, Printer, Share2 } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import { formatCertificateDate } from "@/lib/certificates-core";
import { certificateShareText } from "@/lib/auto-certificates-core";
import type { AutoCertificate } from "@/lib/auto-certificates";

async function shareCertificate(cert: AutoCertificate) {
  const url = `${window.location.origin}${cert.printUrl}`;
  const text = certificateShareText(cert.childName, cert.title);
  if (navigator.share) {
    try {
      await navigator.share({ title: cert.title, text, url });
      return;
    } catch {
      /* user cancelled — fall through to clipboard only on real failure */
      return;
    }
  }
  await navigator.clipboard?.writeText(`${text}\n${url}`).catch(() => {});
}

/**
 * شهادات تلقائية (idea 4): الشهادة بتتكتشف وتتصدر لوحدها لما الطفل يكمل
 * وحدة أو يوصل لهدف، والجديد منها بيظهر هنا باحتفال + طباعة/مشاركة.
 * variant="child" لشهادات الطفل المحدد، variant="parent" لكل الأولاد.
 * نقطة التكامل: «النهارده» (child) ولوحة ولي الأمر (parent).
 */
export function AutoCertificatesCard({ variant = "child" }: { variant?: "child" | "parent" }) {
  const { activeChild } = useApp();
  const [certificates, setCertificates] = useState<AutoCertificate[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [shared, setShared] = useState("");

  useEffect(() => {
    let alive = true;
    fetch("/api/auto-certificates", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("x"))))
      .then((j) => {
        if (!alive) return;
        if (variant === "parent") {
          setCertificates(
            (j.children || []).flatMap((c: { certificates: AutoCertificate[] }) => c.certificates)
          );
        } else {
          setCertificates(j.certificates || []);
        }
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [variant, activeChild?.id]);

  if (failed || !certificates || certificates.length === 0) return null;
  const fresh = certificates.filter((c) => c.isNew);
  const shown = [...fresh, ...certificates.filter((c) => !c.isNew)].slice(0, 4);

  const markSeen = async () => {
    const r = await fetch("/api/auto-certificates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "mark-seen" }),
    }).catch(() => null);
    if (r?.ok) {
      const j = await r.json().catch(() => null);
      if (j?.certificates) setCertificates(j.certificates);
    }
  };

  return (
    <section className="tactile-card rounded-3xl p-5 sm:p-6 space-y-3" data-testid="auto-certificates">
      <h2 className="text-lg font-extrabold text-[#1F242B] flex items-center gap-2">
        <Award className="w-5 h-5 text-[#C44A20]" /> شهادات تلقائية
        <span className="text-xs font-bold text-[#5C6370]">
          بتظهر لوحدها عند إكمال وحدة أو الوصول لهدف — من غير ما حد يعملها يدويًا
        </span>
      </h2>

      {fresh.length > 0 && (
        <div className="p-3.5 rounded-2xl border border-[#E6A817]/50 bg-[#E6A817]/10 flex flex-wrap items-center gap-2" data-testid="auto-certificates-new">
          <PartyPopper className="w-5 h-5 text-[#9A6B16]" />
          <span className="font-extrabold text-[#1F242B] text-sm">
            🎉 شهادة جديدة: {fresh.map((c) => `«${c.title}» لـ${c.childName}`).join("، ")}
          </span>
          {variant === "child" && (
            <button
              type="button"
              onClick={markSeen}
              className="rounded-xl bg-[#146B5E] text-white text-xs font-extrabold px-3 py-1.5 cursor-pointer"
            >
              تمام، شفتها
            </button>
          )}
        </div>
      )}

      <ul className="space-y-2">
        {shown.map((cert) => (
          <li key={cert.id} className="flex items-center gap-2.5 rounded-2xl border border-[#E4D9C8] bg-[#FAF6EE] p-2.5">
            <span className="text-2xl shrink-0" aria-hidden>
              {cert.emoji}
            </span>
            <div className="flex-1 min-w-0">
              <div className="text-sm font-extrabold text-[#1F242B] truncate">
                {cert.title}
                {cert.isNew && <span className="text-[#C44A20]"> • جديد 🎉</span>}
              </div>
              <div className="text-[11px] font-bold text-[#5C6370]">
                {cert.childName} • {formatCertificateDate(cert.earnedAt)}
              </div>
            </div>
            <Link
              href={cert.printUrl}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#C44A20] text-white text-xs font-extrabold px-3 py-2 shrink-0"
            >
              <Printer className="w-3.5 h-3.5" /> اطبع / PDF
            </Link>
            <button
              type="button"
              onClick={async () => {
                await shareCertificate(cert);
                setShared(cert.id);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#F2EADB] text-[#5C6370] text-xs font-extrabold px-3 py-2 shrink-0 cursor-pointer"
              data-testid="auto-certificate-share"
            >
              <Share2 className="w-3.5 h-3.5" /> {shared === cert.id ? "اتنسخ الرابط" : "شارك"}
            </button>
          </li>
        ))}
      </ul>
      <p className="text-[11px] text-[#5C6370]">
        المشاركة بتبعت رابط الشهادة، وفتحه محتاج تسجيل دخول ولي الأمر أو الطفل صاحبها.
      </p>
    </section>
  );
}
