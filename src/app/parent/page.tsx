"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { BarChart3, CalendarCheck, CalendarDays, ClipboardList, Flag, FolderTree, NotebookPen, Plus, Settings, ShieldCheck, Sparkles, Users } from "lucide-react";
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
import type { FolderWithStats } from "@/lib/types";
import { postToServiceWorker } from "@/lib/pwa-client";

type ParentTab = "folders" | "ai" | "report" | "homework" | "children" | "settings" | "admin" | "reports" | "weekly" | "quizzes" | "plan";

function ParentContent() {
  const { authenticated, authLoaded, parentAccount, isOwner, parentQuizzesEnabled, studyPlanEnabled, refreshState, childrenList, activeChild, selectChild } =
    useApp();
  const searchParams = useSearchParams();
  const initialFolderParam = searchParams.get("folder") || "";
  const initialTabParam = searchParams.get("tab") as ParentTab | null;

  const [unlocked, setUnlocked] = useState(authenticated);
  const [tab, setTab] = useState<ParentTab>(
    initialTabParam &&
      ["folders", "ai", "report", "weekly", "homework", "children", "settings", "admin", "reports", "quizzes", "plan"].includes(initialTabParam)
      ? initialTabParam
      : initialFolderParam
        ? "ai"
        : "folders"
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

  const tabs: Array<{ key: ParentTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { key: "folders", label: "المجلدات والمحتوى", icon: FolderTree },
    { key: "ai", label: "استيراد ذكي (PDF / صور)", icon: Sparkles },
    { key: "report", label: "تقرير تقدم الطفل", icon: BarChart3 },
    { key: "weekly", label: "تقرير الأسبوع", icon: CalendarDays },
    { key: "homework", label: "الواجبات", icon: NotebookPen },
    ...(studyPlanEnabled ? [{ key: "plan" as ParentTab, label: "جدول المذاكرة", icon: CalendarCheck }] : []),
    ...(parentQuizzesEnabled ? [{ key: "quizzes" as ParentTab, label: "اختبارات الأولاد", icon: ClipboardList }] : []),
    { key: "children", label: "إدارة الأطفال", icon: Users },
    { key: "settings", label: "الإعدادات والنسخ", icon: Settings },
    ...(isOwner ? [{ key: "reports" as ParentTab, label: "بلاغات الأخطاء", icon: Flag }] : []),
    ...(isOwner ? [{ key: "admin" as ParentTab, label: "إدارة المستخدمين", icon: ShieldCheck }] : []),
  ];

  return (
    <div className="space-y-6">
      {/* Header + Tab Switcher */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1F242B]">لوحة تحكم ولي الأمر</h1>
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

        <div className="flex items-center gap-1.5 bg-[#F2EADB] p-1.5 rounded-2xl border border-[#E4D9C8] overflow-x-auto">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = tab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className={`px-3 py-2 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                  active
                    ? "bg-[#FFFDF9] text-[#1F242B] shadow-xs"
                    : "text-[#5C6370] hover:text-[#1F242B]"
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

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
          <SmartDashboard />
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
