"use client";

import React from "react";
import { LegalFooter } from "./LegalFooter";
import { PublicShell } from "./PublicShell";

export function LegalDocument({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <PublicShell maxWidth="reading" backHref="/login" backLabel="دخول الطالب">
      <div className="w-full space-y-5">
        <div className="space-y-1.5">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1F242B] leading-snug">
            {title}
          </h1>
        </div>

        <article className="tactile-card rounded-3xl p-5 sm:p-8 bg-[#FFFDF9] space-y-5 text-sm leading-7 text-[#1F242B]">
          {children}
        </article>

        <LegalFooter />
      </div>
    </PublicShell>
  );
}
