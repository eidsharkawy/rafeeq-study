"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { BarChart3, CalendarCheck, CalendarDays, ClipboardList, Flag, FolderTree, NotebookPen, Plus, Settings, ShieldCheck, Sparkles, Users, Library, TrendingUp } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AppProvider";
import { AdminParentsTab } from "@/components/parent/AdminParentsTab";
import { AiStudioTab } from "@/components/parent/AiStudioTab";
import { ChildrenManagerTab } from "@/components/parent/ChildrenManagerTab";
import { FoldersManagerTab } from "@/components/parent/FoldersManagerTab";
import { HomeworkTab } from "@/components/parent/HomeworkTab";
import { ParentQuizzesTab } from "@/components/parent/ParentQuizzesTab";
import { StudyPlanTab } from "@/components/parent/StudyPlanTab";
import { PinGate } from "@/components/parent/PinGate";
import { ReportsTab } from "@/components/parent/ReportsTab";
import { ProgressReportTab } from "@/components/parent/ProgressReportTab";
import { SettingsTab } from "@/components/parent/SettingsTab";
import { WeeklyParentReport } from "@/components/parent/WeeklyParentReport";
import { SmartDashboard } from "@/components/parent/SmartDashboard";
import { MockExamsCard } from "@/components/parent/MockExamsCard";
import { SiblingCompetitionCard } from "@/components/SiblingCompetitionCard";
import { WordsOfTheDayParentCard } from "@/components/parent/WordsOfTheDayParentCard";
import { MidyearBreakParentCard } from "@/components/parent/MidyearBreakParentCard";
import { CertificatesParentCard } from "@/components/parent/CertificatesParentCard";
import { InactivityBanner, ParentInsightsCards } from "@/components/parent/ParentInsightsCards";
import { FamilyChallengeCard } from "@/components/FamilyChallengeCard";
import { AutoCertificatesCard } from "@/components/AutoCertificatesCard";
import { WeeklyReportPrintCard } from "@/components/parent/WeeklyReportPrintCard";
import { NextTenParentCard } from "@/components/parent/NextTenParentCard";
import { TenMoreParentCard } from "@/components/parent/TenMoreParentCard";
import { WowParentCard } from "@/components/parent/WowParentCard";
import type { FolderWithStats } from "@/lib/types";
import { postToServiceWorker } from "@/lib/pwa-client";
import { isParentTab, parentNavGroups, type ParentTab } from "@/lib/parent-nav";

const GROUP_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  "المحتوى": Library,
  "المتابعة والتقارير": TrendingUp,
  "الواجبات والجدول": NotebookPen,
  "الإدارة": Settings,
};

const TAB_ICONS: Record<ParentTab, React.ComponentType<{ className?: string }>> = {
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
  const [tab, setTab] = useState<ParentTab>(
    isParentTab(initialTabParam) ? initialTabParam : initialFolderParam ? "ai" : "folders"
  );
  const [folders, setFolders] = useState<FolderWithStats[]>([]);
  const [selectedFolderId, setSelectedFolderId] = useState<string>(initialFolderParam);

  useEffect(() => {
    setUnlocked(authenticated);
  }, [authenticated]);

  const loadFolders = useCallback(async () => {
    const query = activeChild?.id ? `?childId=${encodeURIComponent(activeChild.id)}` : "";
    const res = await fetch(`/api/folders${query}`, { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      const list = (data.folders || []) as FolderWithStats[];
      setFolders(list);
      setSelectedFolderId((prev) => {
        if (prev && list.some((f) => f.id === prev)) return prev;
        return list.find((f) => f.kind === "unit")?.id || list[0]?.id || "";
      });
    }
  }, [activeChild?.id]);

  useEffect(() => {
    if (unlocked) {
      loadFolders();
    }
  }, [unlocked, loadFolders]);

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
      <div className="max-w-md mx-auto my-4 px-4">
        <div className="tactile-card rounded-3xl p-8 text-center text-sm font-bold text-[#5C6370] animate-pulse">
          جاري تحميل الحساب...
        </div>
      </div>
    );
  }

  if (!unlocked && !authenticated) {
    return <PinGate onUnlocked={() => setUnlocked(true)} />;
  }

  const navGroups = parentNavGroups({ studyPlanEnabled, parentQuizzesEnabled, isOwner });

  return (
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
                  <span>{ch.avatar}</span>
                  <span>{ch.name}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setTab("children")}
            className="text-xs font-bold text-[#2457A7] hover:underline inline-flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>إضافة / تعديل طفل</span>
          </button>
        </div>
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
  );
}

export default function ParentPage() {
  return (
    <AppShell variant="parent">
      <Suspense fallback={<div className="h-64 rounded-3xl bg-[#F2EADB] animate-pulse" />}>
        <ParentContent />
      </Suspense>
    </AppShell>
  );
}
