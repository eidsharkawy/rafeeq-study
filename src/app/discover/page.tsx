"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, Compass, Search, X } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { NewBadge } from "@/components/NewBadge";
import { RafiqState } from "@/components/RafiqState";
import { useApp } from "@/components/AppProvider";
import { FEATURE_GROUPS, searchFeatures, type FeatureEntry } from "@/lib/feature-catalog";
import { markFeatureSeen } from "@/lib/new-features";
import { isKgGrade } from "@/lib/grades";

/**
 * «اكتشف»: every feature reachable by name. Search matches Arabic
 * variants (مراجعه = مراجعة). In the simple density only core features
 * show until «كل الميزات» is tapped — but searching always reaches
 * everything, so nothing is ever hidden from a child who knows its name.
 */
export default function DiscoverPage() {
  const { activeChild, density, authenticated, teacherClassesEnabled } = useApp();
  const [query, setQuery] = useState("");
  const [showAll, setShowAll] = useState(false);
  const simple = density === "simple" && !showAll;

  const results = useMemo(
    () =>
      searchFeatures(query, { audience: authenticated ? "all" : "kid", simple, isKg: isKgGrade(activeChild?.grade_level) }).filter(
        (f) => f.flag !== "teacherClasses" || teacherClassesEnabled
      ),
    [query, authenticated, simple, teacherClassesEnabled, activeChild?.grade_level]
  );
  const searching = query.trim().length > 0;

  const openFeature = (f: FeatureEntry) => {
    markFeatureSeen(activeChild?.id, f.newId || f.id);
  };

  const renderCard = (f: FeatureEntry) => (
    <Link
      key={f.id}
      href={f.href}
      onClick={() => openFeature(f)}
      data-testid={`discover-${f.id}`}
      className="ds-card ds-card-interactive flex items-center gap-3 p-4"
    >
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="ds-title">{f.title}</span>
          <NewBadge featureId={f.newId || f.id} />
        </span>
        <span className="ds-body ds-muted mt-0.5 block">{f.desc}</span>
      </span>
      <ChevronLeft className="w-5 h-5 shrink-0 text-[#146B5E]" aria-hidden="true" />
    </Link>
  );

  return (
    <AppShell>
      <section className="space-y-5 pb-6">
        <div>
          <h1 className="flex flex-wrap items-center gap-2.5 text-[22px] sm:text-2xl font-extrabold text-[#1F242B]">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#146B5E]/12 text-[#146B5E]">
              <Compass className="h-6 w-6" aria-hidden="true" />
            </span>
            اكتشف كل الميزات
            <NewBadge featureId="feature-search" />
          </h1>
          <p className="ds-body ds-muted mt-1.5">
            اكتب اسم أي ميزة وهتوصلها على طول — «جدول الضرب»، «قصص»، «امتحان»...
          </p>
        </div>

        <div className="relative flex items-center">
          <Search className="pointer-events-none absolute right-4 h-5 w-5 text-[#5C6370]" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ابحث عن ميزة بالاسم..."
            aria-label="ابحث عن ميزة بالاسم"
            data-testid="discover-search"
            className="ds-input w-full py-3.5 ps-12 pe-11 text-base font-bold"
          />
          {searching && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="مسح البحث"
              className="ds-icon-btn absolute left-2.5 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {results.length === 0 ? (
          <RafiqState
            kind="empty"
            title={`ملقيتش ميزة اسمها «${query.trim()}»`}
            body="جرّب كلمة أبسط، زي «قصص» أو «امتحان» أو «كلمات». أنا متأكد هنلاقيها مع بعض!"
            action={{ label: "امسح البحث وشوف الكل", onClick: () => setQuery("") }}
          />
        ) : searching ? (
          <div className="grid gap-3 sm:grid-cols-2" data-testid="discover-results">
            {results.map(renderCard)}
          </div>
        ) : (
          FEATURE_GROUPS.map((group) => {
            const items = results.filter((f) => f.group === group.id);
            if (items.length === 0) return null;
            return (
              <div key={group.id} className="space-y-3">
                <h2 className="ds-section-title">{group.label}</h2>
                <div className="grid gap-3 sm:grid-cols-2">{items.map(renderCard)}</div>
              </div>
            );
          })
        )}

        {density === "simple" && !searching && (
          <button
            type="button"
            onClick={() => setShowAll((v) => !v)}
            className="ds-btn ds-btn-secondary w-full cursor-pointer"
            data-testid="discover-toggle-all"
          >
            {showAll ? "ارجع للميزات الأساسية بس" : "شوف كل الميزات"}
          </button>
        )}
      </section>
    </AppShell>
  );
}
