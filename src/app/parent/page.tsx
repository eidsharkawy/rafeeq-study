"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { BarChart3, CalendarCheck, CalendarDays, ClipboardList, Flag, FolderTree, NotebookPen, Plus, Settings, ShieldCheck, Sparkles, Sun, Users, Library, TrendingUp } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ChildAvatarBadge } from "@/components/ChildAvatarBadge";
import { useApp } from "@/components/AppProvider";
import dynamic from "next/dynamic";
import { PinGate } from "@/components/parent/PinGate";

// Lazy tabs: only the open tab's code downloads, not all of them up front.
const AdminParentsTab = dynamic(() => import("@/components/parent/AdminParentsTab").then((m) => m.AdminParentsTab), { loading: () => <div className="h-40 rounded-3xl bg-[#F2EADB]/70 animate-pulse" /> });
const AiStudioTab = dynamic(() => import("@/components/parent/AiStudioTab").then((m) => m.AiStudioTab), { loading: () => <div className="h-40 rounded-3xl bg-[#F2EADB]/70 animate-pulse" /> });
const ChildrenManagerTab = dynamic(() => import("@/components/parent/ChildrenManagerTab").then((m) => m.ChildrenManagerTab), { loading: () => <div className="h-40 rounded-3xl bg-[#F2EADB]/70 animate-pulse" /> });
const FoldersManagerTab = dynamic(() => import("@/components/parent/FoldersManagerTab").then((m) => m.FoldersManagerTab), { loading: () => <div className="h-40 rounded-3xl bg-[#F2EADB]/70 animate-pulse" /> });
const HomeworkTab = dynamic(() => import("@/components/parent/HomeworkTab").then((m) => m.HomeworkTab), { loading: () => <div className="h-40 rounded-3xl bg-[#F2EADB]/70 animate-pulse" /> });
const ParentQuizzesTab = dynamic(() => import("@/components/parent/ParentQuizzesTab").then((m) => m.ParentQuizzesTab), { loading: () => <div className="h-40 rounded-3xl bg-[#F2EADB]/70 animate-pulse" /> });
const StudyPlanTab = dynamic(() => import("@/components/parent/StudyPlanTab").then((m) => m.StudyPlanTab), { loading: () => <div className="h-40 rounded-3xl bg-[#F2EADB]/70 animate-pulse" /> });
const ReportsTab = dynamic(() => import("@/components/parent/ReportsTab").then((m) => m.ReportsTab), { loading: () => <div className="h-40 rounded-3xl bg-[#F2EADB]/70 animate-pulse" /> });
const ProgressReportTab = dynamic(() => import("@/components/parent/ProgressReportTab").then((m) => m.ProgressReportTab), { loading: () => <div className="h-40 rounded-3xl bg-[#F2EADB]/70 animate-pulse" /> });
const SettingsTab = dynamic(() => import("@/components/parent/SettingsTab").then((m) => m.SettingsTab), { loading: () => <div className="h-40 rounded-3xl bg-[#F2EADB]/70 animate-pulse" /> });
const WeeklyParentReport = dynamic(() => import("@/components/parent/WeeklyParentReport").then((m) => m.WeeklyParentReport), { loading: () => <div className="h-40 rounded-3xl bg-[#F2EADB]/70 animate-pulse" /> });
const ParentSummaryTab = dynamic(() => import("@/components/parent/ParentSummaryTab").then((m) => m.ParentSummaryTab), { loading: () => <div className="h-40 rounded-3xl bg-[#F2EADB]/70 animate-pulse" /> });
const SmartDashboard = dynamic(() => import("@/components/parent/SmartDashboard").then((m) => m.SmartDashboard), { loading: () => <div className="h-40 rounded-3xl bg-[#F2EADB]/70 animate-pulse" /> });
const MockExamsCard = dynamic(() => import("@/components/parent/MockExamsCard").then((m) => m.MockExamsCard), { loading: () => <div className="h-40 rounded-3xl bg-[#F2EADB]/70 animate-pulse" /> });
const SiblingCompetitionCard = dynamic(() => import("@/components/SiblingCompetitionCard").then((m) => m.SiblingCompetitionCard), { loading: () => <div className="h-40 rounded-3xl bg-[#F2EADB]/70 animate-pulse" /> });
const WordsOfTheDayParentCard = dynamic(() => import("@/components/parent/WordsOfTheDayParentCard").then((m) => m.WordsOfTheDayParentCard), { loading: () => <div className="h-40 rounded-3xl bg-[#F2EADB]/70 animate-pulse" /> });
const MidyearBreakParentCard = dynamic(() => import("@/components/parent/MidyearBreakParentCard").then((m) => m.MidyearBreakParentCard), { loading: () => <div className="h-40 rounded-3xl bg-[#F2EADB]/70 animate-pulse" /> });
const CertificatesParentCard = dynamic(() => import("@/components/parent/CertificatesParentCard").then((m) => m.CertificatesParentCard), { loading: () => <div className="h-40 rounded-3xl bg-[#F2EADB]/70 animate-pulse" /> });
const FamilyChallengeCard = dynamic(() => import("@/components/FamilyChallengeCard").then((m) => m.FamilyChallengeCard), { loading: () => <div className="h-40 rounded-3xl bg-[#F2EADB]/70 animate-pulse" /> });
const AutoCertificatesCard = dynamic(() => import("@/components/AutoCertificatesCard").then((m) => m.AutoCertificatesCard), { loading: () => <div className="h-40 rounded-3xl bg-[#F2EADB]/70 animate-pulse" /> });
const WeeklyReportPrintCard = dynamic(() => import("@/components/parent/WeeklyReportPrintCard").then((m) => m.WeeklyReportPrintCard), { loading: () => <div className="h-40 rounded-3xl bg-[#F2EADB]/70 animate-pulse" /> });
const NextTenParentCard = dynamic(() => import("@/components/parent/NextTenParentCard").then((m) => m.NextTenParentCard), { loading: () => <div className="h-40 rounded-3xl bg-[#F2EADB]/70 animate-pulse" /> });
const TenMoreParentCard = dynamic(() => import("@/components/parent/TenMoreParentCard").then((m) => m.TenMoreParentCard), { loading: () => <div className="h-40 rounded-3xl bg-[#F2EADB]/70 animate-pulse" /> });
const WowParentCard = dynamic(() => import("@/components/parent/WowParentCard").then((m) => m.WowParentCard), { loading: () => <div className="h-40 rounded-3xl bg-[#F2EADB]/70 animate-pulse" /> });
const PerfInsightsCard = dynamic(() => import("@/components/parent/PerfInsightsCard").then((m) => m.PerfInsightsCard), { loading: () => <div className="h-40 rounded-3xl bg-[#F2EADB]/70 animate-pulse" /> });
import { InactivityBanner } from "@/components/parent/ParentInsightsCards";
import { ParentClassesCard } from "@/components/parent/ParentClassesCard";
const ParentInsightsCards = dynamic(() => import("@/components/parent/ParentInsightsCards").then((m) => m.ParentInsightsCards), { loading: () => <div className="h-40 rounded-3xl bg-[#F2EADB]/70 animate-pulse" /> });
import type { FolderWithStats } from "@/lib/types";
import { postToServiceWorker } from "@/lib/pwa-client";
import { isParentTab, parentNavGroups, type ParentTab } from "@/lib/parent-nav";

const GROUP_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  "الملخص": Sun,
  "المحتوى": Library,
  "المتابعة والتقارير": TrendingUp,
  "الواجبات والجدول": NotebookPen,
  "الإدارة": Settings,
};

const TAB_ICONS: Record<ParentTab, React.ComponentType<{ className?: string }>> = {
  summary: Sun,
  folders: FolderTree,
  ai: Sparkles,
  report: BarChart3,
  weekly: CalendarDays,
  homework: NotebookPen,
  plan: CalendarCheck,
  quizzes: ClipboardList,
  children: Users,
  settings: Settings,
  reports: Flag,
  admin: ShieldCheck,
};

function ParentContent() {
  const { authenticated, authLoaded, parentAccount, isOwner, parentQuizzesEnabled, studyPlanEnabled, refreshState, childrenList, activeChild, selectChild } =
    useApp();
  const searchParams = useSearchParams();
  const initialFolderParam = searchParams.get("folder") || "";
  const initialTabParam = searchParams.get("tab") as ParentTab | null;

  const [unlocked, setUnlocked] = useState(authenticated);
  // Summary first: the dashboard opens on «ملخص اليوم» unless a deep
  // link (?tab= / ?folder=) asks for a specific section.
  const [tab, setTab] = useState<ParentTab>(
    isParentTab(initialTabParam) ? initialTabParam : initialFolderParam ? "ai" : "summary"
  );
  const [folders, setFolders] = useState<FolderWithStats[]>([]);
  const [selectedFolderId, setSelectedFolderId] = useState<string>(initialFolderParam);

  // «unlocked» follows the auth state whenever it changes (local lock /
  // unlock actions still set it directly between auth changes).
  const [prevAuthenticated, setPrevAuthenticated] = useState(authenticated);
  if (prevAuthenticated !== authenticated) {
    setPrevAuthenticated(authenticated);
    setUnlocked(authenticated);
  }

  const activeChildId = activeChild?.id;
  const fetchFolders = useCallback(async (): Promise<FolderWithStats[] | null> => {
    const query = activeChildId ? `?childId=${encodeURIComponent(activeChildId)}` : "";
    const res = await fetch(`/api/folders${query}`, { cache: "no-store" });
    if (!res.ok) return null;
    const data = await res.json();
    return (data.folders || []) as FolderWithStats[];
  }, [activeChildId]);

  const applyFolders = useCallback((list: FolderWithStats[] | null) => {
    if (list === null) return;
    setFolders(list);
    setSelectedFolderId((prev) => {
      if (prev && list.some((f) => f.id === prev)) return prev;
      return list.find((f) => f.kind === "unit")?.id || list[0]?.id || "";
    });
  }, []);

  const loadFolders = useCallback(async () => {
    applyFolders(await fetchFolders());
  }, [fetchFolders, applyFolders]);

  useEffect(() => {
    if (!unlocked) return;
    let cancelled = false;
    fetchFolders().then((list) => {
      if (!cancelled) applyFolders(list);
    });
    return () => {
      cancelled = true;
    };
  }, [unlocked, fetchFolders, applyFolders]);

  const handleLogout = async () => {
    postToServiceWorker({ type: "logout" });
    await fetch("/api/auth/parent", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "logout" }),
    });
    setUnlocked(false);
    await refreshState();
  };

  // Wait for the account/settings fetch so the PIN screen never flashes (or opens wrongly).
  if (!authLoaded) {
    return (
      <div className="retro-paper-bg min-h-dvh flex items-center justify-center px-4">
        <div className="w-full max-w-md tactile-card rounded-3xl p-8 text-center text-sm font-bold text-[#5C6370] animate-pulse">
          جاري تحميل الحساب...
        </div>
      </div>
    );
  }

  if (!unlocked && !authenticated) {
    return <PinGate onUnlocked={() => setUnlocked(true)} />;
  }

  if (parentAccount?.role === "teacher") {
    return (
      <AppShell variant="parent">
        <div className="max-w-md mx-auto my-4 px-4">
          <div className="tactile-card rounded-3xl p-8 text-center space-y-4">
            <p className="text-base font-extrabold text-[#1F242B]">حسابك معتمد كمدرس</p>
            <p className="text-sm font-bold text-[#5C6370]">لوحة ولي الأمر مش متاحة لحساب المدرس. فصلك وطلابك في صفحة المدرسين.</p>
            <a href="/teacher" className="tactile-btn tactile-btn-primary px-5 py-3 rounded-2xl text-sm font-extrabold inline-flex min-h-[48px] items-center">
              روح لصفحة فصلك
            </a>
          </div>
        </div>
      </AppShell>
    );
  }

  const navGroups = parentNavGroups({ studyPlanEnabled, parentQuizzesEnabled, isOwner });

  return (
    <AppShell variant="parent">
    <div className="space-y-6">
      {/* Header */}
      <div>
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1F242B] flex items-center gap-[10px]">
              <span className="w-[42px] h-[42px] rounded-[14px] bg-[#146B5E]/12 text-[#146B5E] flex items-center justify-center shrink-0">
                <ShieldCheck className="w-[22px] h-[22px]" aria-hidden="true" />
              </span>
              لوحة تحكم ولي الأمر
            </h1>
            {parentAccount && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#FFFDF9] border border-[#E4D9C8] text-xs font-bold text-[#1F242B]">
                <span>{parentAccount.name || parentAccount.email}</span>
                {isOwner && (
                  <span className="px-1.5 py-0.5 rounded-full bg-[#146B5E] text-[#FFFDF9] text-[10px]">
                    المالك
                  </span>
                )}
              </span>
            )}
          </div>
          <p className="text-xs sm:text-sm text-[#5C6370]">
            نظّم ملف كل طفل بشكل منفصل، وارفع الكتب أو الصور لاستخراج الكلمات والاختبارات
          </p>
        </div>

      </div>

      {/* Sections: vertical sidebar on laptop/desktop (start side in RTL),
          wrapping chip grid on small screens. No horizontal scrolling —
          every section is visible and one click away. Fixed px sizes so
          kids-mode root font (19px) cannot inflate the nav. */}
      <div className="flex flex-col lg:flex-row lg:items-start gap-[20px]">
        <nav
          aria-label="أقسام لوحة ولي الأمر"
          className="tactile-card rounded-[24px] p-[14px] space-y-[16px] lg:sticky lg:top-[84px] lg:w-[244px] lg:shrink-0"
        >
          {navGroups.map((group) => (
            <div key={group.title}>
              <p className="px-[8px] mb-[6px] text-[11px] font-extrabold tracking-wide text-[#5C6370] flex items-center gap-[6px]">
                {(() => { const GroupIcon = GROUP_ICONS[group.title]; return GroupIcon ? <GroupIcon className="w-[14px] h-[14px] shrink-0" /> : null; })()}
                {group.title}
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-1 gap-[6px]">
                {group.items.map((t) => {
                  const Icon = TAB_ICONS[t.key];
                  const active = tab === t.key;
                  return (
                    <button
                      key={t.key}
                      type="button"
                      onClick={() => setTab(t.key)}
                      aria-current={active ? "page" : undefined}
                      className={`flex items-center gap-[8px] w-full text-start px-[12px] py-[10px] rounded-[14px] text-[13px] sm:text-[14px] font-bold leading-snug transition-colors cursor-pointer ${
                        active
                          ? "bg-[#146B5E] text-[#FFFDF9] shadow-xs"
                          : "text-[#5C6370] hover:bg-[#F2EADB] hover:text-[#1F242B]"
                      }`}
                    >
                      <Icon className="w-[18px] h-[18px] shrink-0" />
                      <span>{t.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="flex-1 min-w-0 space-y-6">
      <InactivityBanner />
      {/* Active Child Switcher Bar */}
      {childrenList.length > 0 && (
        <div className="tactile-card rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-[#5C6370]">الطفل المحدد حالياً:</span>
            {childrenList.map((ch) => {
              const isCurrent = ch.id === activeChild?.id;
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => selectChild(ch.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                    isCurrent
                      ? "bg-[#1F242B] text-[#FFFDF9]"
                      : "bg-[#FAF6EE] border border-[#E4D9C8] text-[#1F242B] hover:border-[#2457A7]"
                  }`}
                >
                  <ChildAvatarBadge avatar={ch.avatar} size="xs" />
                  <span>{ch.name}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setTab("children")}
            className="text-xs font-bold text-[#2457A7] hover:underline inline-flex items-center gap-1 cursor-pointer min-h-[44px] px-2 -mx-2"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>إضافة / تعديل طفل</span>
          </button>
        </div>
      )}

      {tab === "summary" && (
        <>
          <ParentClassesCard />
          <ParentSummaryTab onOpenTab={setTab} />
        </>
      )}

      {tab === "folders" && (
        <FoldersManagerTab
          key={activeChild?.id || "default"}
          folders={folders}
          selectedFolderId={selectedFolderId}
          onSelectFolder={setSelectedFolderId}
          onRefreshFolders={loadFolders}
          onOpenAiStudio={(id) => {
            setSelectedFolderId(id);
            setTab("ai");
          }}
        />
      )}

      {tab === "ai" && (
        <AiStudioTab
          key={activeChild?.id || "default"}
          folders={folders}
          initialFolderId={selectedFolderId}
          onSaved={async (id) => {
            await loadFolders();
            setSelectedFolderId(id);
          }}
        />
      )}

      {tab === "report" && <ProgressReportTab />}

      {tab === "weekly" && (
        <div className="space-y-8">
          <PerfInsightsCard />
          <ParentInsightsCards />
          <SmartDashboard />
          <WordsOfTheDayParentCard />
          <MidyearBreakParentCard />
          <CertificatesParentCard />
          <AutoCertificatesCard variant="parent" />
          <SiblingCompetitionCard variant="parent" />
          <FamilyChallengeCard variant="parent" />
          <MockExamsCard />
          <WeeklyReportPrintCard />
          <NextTenParentCard />
          <TenMoreParentCard />
          <WowParentCard />
          <WeeklyParentReport key={activeChild?.id || "default"} />
        </div>
      )}

      {tab === "homework" && <HomeworkTab />}

      {tab === "quizzes" && parentQuizzesEnabled && <ParentQuizzesTab />}
      {tab === "plan" && studyPlanEnabled && <StudyPlanTab />}

      {tab === "children" && <ChildrenManagerTab onChildChanged={loadFolders} />}

      {tab === "settings" && <SettingsTab onLogout={handleLogout} />}

      {tab === "reports" && isOwner && <ReportsTab />}

      {tab === "admin" && isOwner && <AdminParentsTab />}
        </div>
      </div>
    </div>
    </AppShell>
  );
}

export default function ParentPage() {
  return (
    <Suspense
      fallback={
        <div className="retro-paper-bg min-h-dvh flex items-center justify-center px-4">
          <div className="w-full max-w-md h-64 rounded-3xl bg-[#F2EADB] animate-pulse" />
        </div>
      }
    >
      <ParentContent />
    </Suspense>
  );
}
