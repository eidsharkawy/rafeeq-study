"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlarmClock,
  AudioLines,
  Award,
  BarChart3,
  Blocks,
  BookOpen,
  BookOpenCheck,
  BookOpenText,
  Bot,
  Brain,
  Calculator,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  CalendarRange,
  ClipboardCheck,
  ClipboardList,
  Compass,
  Crosshair,
  Eraser,
  FileUp,
  FlaskConical,
  FolderOpen,
  Gamepad2,
  Gem,
  GraduationCap,
  Headphones,
  History,
  Layers,
  Library,
  Lightbulb,
  ListOrdered,
  Map,
  Medal,
  Mic,
  Moon,
  NotebookPen,
  Palette,
  PenLine,
  Route,
  School,
  Search,
  Settings,
  ShoppingBag,
  Sigma,
  SpellCheck,
  Swords,
  Target,
  Timer,
  Trophy,
  Users,
  X,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { NewBadge } from "@/components/NewBadge";
import { RafiqState } from "@/components/RafiqState";
import { useApp } from "@/components/AppProvider";
import { FEATURE_GROUPS, searchFeatures, type FeatureEntry } from "@/lib/feature-catalog";
import { markFeatureSeen } from "@/lib/new-features";
import { isKgGrade } from "@/lib/grades";
import "../mobile-screens.css";

/**
 * «اكتشف» as a phone app launcher: sticky compact search on top, then a
 * coloured icon grid grouped by small section titles (3 columns on a
 * phone, 4–5 on a tablet). Each tile is icon + short name only — the
 * long description moved to aria-label/title so search and screen
 * readers still reach everything by name. Search matches Arabic
 * variants (مراجعه = مراجعة). In the simple density only core features
 * show until «كل الميزات» is tapped — but searching always reaches
 * everything, so nothing is ever hidden from a child who knows its name.
 */

const FEATURE_ICONS: Record<string, LucideIcon> = {
  "daily-review": CalendarCheck,
  homework: NotebookPen,
  quizzes: ClipboardList,
  mistakes: Eraser,
  "saturday-test": CalendarDays,
  "focus-review": Crosshair,
  "exam-tomorrow": AlarmClock,
  schedule: CalendarClock,
  "bedtime-review": Moon,
  "bedtime-flashcards": Layers,
  "bedtime-story": BookOpenText,
  "finals-revision": GraduationCap,
  "midyear-break": Lightbulb,
  library: Library,
  "my-books": BookOpenCheck,
  lectures: Headphones,
  "weak-words": SpellCheck,
  "times-tables": Calculator,
  "daily-math": Sigma,
  "math-steps": ListOrdered,
  dictation: PenLine,
  "arabic-reading": BookOpen,
  pronunciation: Mic,
  assistant: Bot,
  "mini-tutor": School,
  "voice-buddy": AudioLines,
  "smart-bank": Brain,
  "virtual-lab": FlaskConical,
  "word-stories": BookOpenText,
  stories: Library,
  kg: Blocks,
  "focus-timer": Timer,
  "games-arcade": Gamepad2,
  challenges: Target,
  "challenge-plus": Brain,
  duel: Swords,
  "family-live": Users,
  adventure: Map,
  season: Trophy,
  "word-sprint": Zap,
  "treasure-map": Gem,
  exam: ClipboardCheck,
  "exam-simulator": ClipboardList,
  levels: Route,
  "student-settings": Palette,
  journey: Map,
  store: ShoppingBag,
  honor: Medal,
  certificates: Award,
  "student-history": History,
  "my-class": School,
  report: BarChart3,
  "parent-summary": ClipboardList,
  "parent-weekly": CalendarRange,
  "parent-report": BarChart3,
  "parent-folders": FolderOpen,
  "parent-ai": FileUp,
  "parent-homework": NotebookPen,
  "parent-plan": CalendarDays,
  "parent-quizzes": ClipboardCheck,
  "parent-children": Users,
  "parent-settings": Settings,
};

/* One colour per tile, cycled deterministically so the grid looks like
   an app launcher instead of a list of identical cards. */
const TILE_COLORS = ["#146B5E", "#C44A20", "#2457A7", "#6D28D9", "#B45309", "#0F766E", "#BE185D", "#15803D"];

function tileColor(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return TILE_COLORS[h % TILE_COLORS.length];
}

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

  const renderTile = (f: FeatureEntry) => {
    const Icon = FEATURE_ICONS[f.id] || Compass;
    return (
      <Link
        key={f.id}
        href={f.href}
        onClick={() => openFeature(f)}
        data-testid={`discover-${f.id}`}
        aria-label={`${f.title} — ${f.desc}`}
        title={f.desc}
        className="ms-tile"
      >
        <NewBadge featureId={f.newId || f.id} className="ms-tile-badge" />
        <span className="ms-tile-icon" style={{ "--tile": tileColor(f.id) } as React.CSSProperties} aria-hidden="true">
          <Icon />
        </span>
        <span className="ms-tile-label ms-clamp2">{f.title}</span>
      </Link>
    );
  };

  return (
    <AppShell>
      <section className="ms-page space-y-4 pb-6">
        <div className="ms-head">
          <span className="ms-head-icon" aria-hidden="true">
            <Compass className="h-6 w-6" />
          </span>
          <div className="min-w-0">
            <h1 className="ms-head-title flex flex-wrap items-center gap-2">
              اكتشف
              <NewBadge featureId="feature-search" />
            </h1>
            <p className="ms-head-sub">كل ميزات رفيق في مكان واحد</p>
          </div>
        </div>

        <div className="ms-searchbar">
          <div className="ms-search">
            <Search className="ms-search-icon" aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ابحث عن ميزة... «قصص»، «امتحان»"
              aria-label="ابحث عن ميزة بالاسم"
              data-testid="discover-search"
              className="ms-search-input"
            />
            {searching && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="مسح البحث"
                className="ms-search-clear"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {results.length === 0 ? (
          <RafiqState
            kind="empty"
            title={`ملقيتش ميزة اسمها «${query.trim()}»`}
            body="جرّب كلمة أبسط، زي «قصص» أو «امتحان» أو «كلمات». أنا متأكد هنلاقيها مع بعض!"
            action={{ label: "امسح البحث وشوف الكل", onClick: () => setQuery("") }}
          />
        ) : searching ? (
          <div className="space-y-2.5">
            <h2 className="ms-section-head">
              نتائج البحث
              <span className="ms-count">{results.length}</span>
            </h2>
            <div className="ms-icon-grid" data-testid="discover-results">
              {results.map(renderTile)}
            </div>
          </div>
        ) : (
          FEATURE_GROUPS.map((group) => {
            const items = results.filter((f) => f.group === group.id);
            if (items.length === 0) return null;
            return (
              <div key={group.id} className="space-y-2.5">
                <h2 className="ms-section-head">
                  {group.label}
                  <span className="ms-count">{items.length}</span>
                </h2>
                <div className="ms-icon-grid">{items.map(renderTile)}</div>
              </div>
            );
          })
        )}

        {density === "simple" && !searching && (
          <button
            type="button"
            onClick={() => setShowAll((v) => !v)}
            className="ds-btn ds-btn-secondary ms-toggle-all"
            data-testid="discover-toggle-all"
          >
            {showAll ? "ارجع للميزات الأساسية بس" : "شوف كل الميزات"}
          </button>
        )}
      </section>
    </AppShell>
  );
}
