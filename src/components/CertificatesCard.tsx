"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Award, ChevronLeft } from "lucide-react";
import { useApp } from "@/components/AppProvider";
import type { IssuedCertificate } from "@/lib/certificates-core";

/** بطاقة شهادات الطفل في الرئيسية: عدد شهاداته وآخر واحدة، وبتفتح قايمته. */
export function CertificatesCard() {
  const { activeChild } = useApp();
  const [loaded, setLoaded] = useState<{
    childId: string | undefined;
    certificates: IssuedCertificate[];
  } | null>(null);
  const certificates =
    loaded && loaded.childId === activeChild?.id ? loaded.certificates : null;

  useEffect(() => {
    let alive = true;
    const childId = activeChild?.id;
    fetch("/api/learn/certificates", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((j) => alive && setLoaded({ childId, certificates: j.certificates || [] }))
      .catch(() => alive && setLoaded(null));
    return () => {
      alive = false;
    };
  }, [activeChild?.id]);

  if (!certificates || certificates.length === 0) return null;
  const latest = certificates[0];

  return (
    <section className="mb-6" data-testid="certificates-card">
      <Link
        href="/certificates"
        className="tactile-card tactile-card-interactive rounded-3xl p-4 sm:p-5 border-2 border-[#E6A817]/40 flex flex-wrap items-center justify-between gap-3"
      >
        <h2 className="flex items-center gap-2 font-extrabold text-[#1F242B]">
          <Award className="w-5 h-5 text-[#C44A20]" />
          شهاداتي
          <span className="text-xs font-bold text-[#5C6370]">
            عندك {certificates.length} شهادة — آخرها «{latest.title}» {latest.emoji}
          </span>
        </h2>
        <span className="inline-flex items-center gap-1 rounded-full bg-[#C44A20] text-white text-sm font-bold px-4 py-2">
          شوف شهاداتك <ChevronLeft className="w-4 h-4" />
        </span>
      </Link>
    </section>
  );
}
