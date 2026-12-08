"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Award, Printer } from "lucide-react";
import { formatCertificateDate, type IssuedCertificate } from "@/lib/certificates-core";

interface ChildCertificates {
  child: { id: string; name: string; avatar: string; color: string; grade_level: string };
  certificates: IssuedCertificate[];
}

/**
 * شهادات الإنجاز القابلة للطباعة عند ولي الأمر: لكل طفل شهاداته اللي
 * كسبها فعلًا (وحدة مكتملة / جدول ضرب / الشهادة الشاملة / شارة)، وزر
 * طباعة بيفتح الشهادة بعرض الصفحة عشان تتطبع أو تتحفظ PDF.
 */
export function CertificatesParentCard() {
  const [data, setData] = useState<{ children: ChildCertificates[] } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    fetch("/api/parent/certificates", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((j) => alive && setData(j))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, []);

  if (failed) return null;
  if (!data)
    return (
      <div className="h-40 rounded-3xl bg-[#F2EADB] animate-pulse" data-testid="certificates-parent-loading" />
    );
  if (data.children.length === 0) return null;

  return (
    <section className="tactile-card rounded-3xl p-5 sm:p-6 space-y-4" data-testid="certificates-parent">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-extrabold text-[#1F242B] flex items-center gap-2">
          <Award className="w-5 h-5 text-[#C44A20]" /> شهادات الإنجاز
        </h2>
        <span className="px-3 py-1.5 rounded-xl bg-[#F2EADB] text-xs font-bold text-[#5C6370]">
          قابلة للطباعة أو الحفظ PDF
        </span>
      </div>
      <p className="text-sm font-bold text-[#5C6370] leading-relaxed">
        الشهادة بتظهر هنا لما الطفل يكمل وحدة (٨٠٪ من عناصرها على الأقل بمستوى إتقان ٣+) أو يتقن
        جدول ضرب أو يكسب شارة. افتح الشهادة واطبعها أو احفظها PDF من نافذة الطباعة.
      </p>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {data.children.map(({ child, certificates }) => (
          <div key={child.id} className="p-3.5 rounded-2xl border border-[#E4D9C8] bg-[#FAF6EE] space-y-3">
            <div className="flex items-center gap-2.5">
              <span
                className="w-10 h-10 rounded-2xl flex items-center justify-center text-xl shrink-0"
                style={{ background: `${child.color}22` }}
              >
                {child.avatar}
              </span>
              <div className="flex-1 min-w-0">
                <div className="font-extrabold text-[#1F242B] truncate">{child.name}</div>
                <div className="text-[11px] font-bold text-[#5C6370]">
                  {child.grade_level} • {certificates.length} شهادة
                </div>
              </div>
            </div>
            {certificates.length === 0 ? (
              <p className="text-xs font-bold text-[#5C6370]">
                لسه مفيش شهادات — أول شهادة بتظهر لما يكمل وحدة أو يتقن جدول ضرب. 💪
              </p>
            ) : (
              <ul className="space-y-2">
                {certificates.map((cert) => (
                  <li
                    key={cert.id}
                    className="flex items-center gap-2.5 rounded-2xl border border-[#E4D9C8] bg-[#FFFDF9] p-2.5"
                  >
                    <span className="text-2xl shrink-0" aria-hidden>
                      {cert.emoji}
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-extrabold text-[#1F242B] truncate">{cert.title}</div>
                      <div className="text-[11px] font-bold text-[#5C6370]">
                        {formatCertificateDate(cert.earnedAt)}
                      </div>
                    </div>
                    <Link
                      href={`/certificates/${cert.id}`}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#C44A20] text-white text-xs font-extrabold px-3 py-2 shrink-0"
                      data-testid="certificate-print-link"
                    >
                      <Printer className="w-3.5 h-3.5" /> اطبع / PDF
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
