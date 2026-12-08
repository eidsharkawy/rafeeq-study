"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Award, Printer } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AppProvider";
import { formatCertificateDate, type IssuedCertificate } from "@/lib/certificates-core";

/** قايمة شهادات الطفل نفسه، وكل شهادة بتتفتح للعرض والطباعة. */
export default function CertificatesPage() {
  const { activeChild } = useApp();
  const [certificates, setCertificates] = useState<IssuedCertificate[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    fetch("/api/learn/certificates", { cache: "no-store" })
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || "تعذر تحميل الشهادات");
        return j;
      })
      .then((j) => alive && setCertificates(j.certificates || []))
      .catch((e) => alive && setError(e instanceof Error ? e.message : "تعذر التحميل"));
    return () => {
      alive = false;
    };
  }, [activeChild?.id]);

  return (
    <AppShell>
      <div className="space-y-5 max-w-3xl mx-auto">
        <h1 className="text-2xl font-extrabold text-[#1F242B] flex items-center gap-2">
          <Award className="w-6 h-6 text-[#C44A20]" /> شهاداتي
          {activeChild?.name ? (
            <span className="text-sm font-bold text-[#5C6370]">يا {activeChild.name} 🎉</span>
          ) : null}
        </h1>
        {error ? (
          <div className="tactile-card rounded-3xl p-8 text-center font-bold text-[#C93B3B]">{error}</div>
        ) : certificates === null ? (
          <div className="h-48 rounded-3xl bg-[#F2EADB] animate-pulse" />
        ) : certificates.length === 0 ? (
          <div className="tactile-card rounded-3xl p-8 text-center space-y-2">
            <div className="text-4xl">🏅</div>
            <p className="font-extrabold text-[#1F242B]">لسه مفيش شهادات</p>
            <p className="text-sm font-bold text-[#5C6370]">
              كمّل وحدة أو أتقن جدول ضرب وهتلاقي شهادتك هنا باسمك، جاهزة للطباعة!
            </p>
          </div>
        ) : (
          <ul className="space-y-3">
            {certificates.map((cert) => (
              <li
                key={cert.id}
                className="tactile-card rounded-3xl p-4 flex items-center gap-3"
                data-testid="certificate-row"
              >
                <span className="text-4xl shrink-0" aria-hidden>
                  {cert.emoji}
                </span>
                <div className="flex-1 min-w-0">
                  <div className="font-extrabold text-[#1F242B]">{cert.title}</div>
                  <div className="text-xs font-bold text-[#5C6370]">
                    {formatCertificateDate(cert.earnedAt)} • {cert.detail}
                  </div>
                </div>
                <Link
                  href={`/certificates/${cert.id}`}
                  className="inline-flex items-center gap-1.5 rounded-2xl bg-[#C44A20] text-white text-sm font-extrabold px-4 py-2.5 shrink-0"
                >
                  <Printer className="w-4 h-4" /> اعرض واطبع
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </AppShell>
  );
}
