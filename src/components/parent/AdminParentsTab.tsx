"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Ban,
  BookOpen,
  Building2,
  CheckCircle2,
  Copy,
  GraduationCap,
  HardDrive,
  Hourglass,
  Plus,
  RefreshCw,
  School,
  ShieldCheck,
  Users,
} from "lucide-react";
import type { ParentAccount } from "@/lib/types";

interface AdminSchoolRow {
  id: string;
  name: string;
  coordinator_id: string;
  coordinator_name: string;
  join_code: string;
  code_active: boolean;
  members_count: number;
  pending_requests_count: number;
  classes_count: number;
  created_at: string;
}

interface EligibleCoordinator {
  id: string;
  name: string;
  email: string;
}

export function AdminParentsTab() {
  const [parents, setParents] = useState<ParentAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [classesFlag, setClassesFlag] = useState<"env" | "setting" | "off" | null>(null);
  const [flagBusy, setFlagBusy] = useState(false);

  // Owner school management state
  const [schools, setSchools] = useState<AdminSchoolRow[]>([]);
  const [eligibleCoordinators, setEligibleCoordinators] = useState<EligibleCoordinator[]>([]);
  const [schoolsLoading, setSchoolsLoading] = useState(true);
  const [schoolName, setSchoolName] = useState("");
  const [coordinatorId, setCoordinatorId] = useState("");
  const [creatingSchool, setCreatingSchool] = useState(false);
  const [schoolError, setSchoolError] = useState("");
  const [schoolNotice, setSchoolNotice] = useState("");
  const [copiedSchoolId, setCopiedSchoolId] = useState("");

  const applySchools = useCallback((data: {
    schools?: unknown;
    eligible_coordinators?: unknown;
  }) => {
    setSchools(Array.isArray(data.schools) ? (data.schools as AdminSchoolRow[]) : []);
    const eligible = Array.isArray(data.eligible_coordinators)
      ? (data.eligible_coordinators as EligibleCoordinator[])
      : [];
    setEligibleCoordinators(eligible);
    setCoordinatorId((prev) => (prev && eligible.some((c) => c.id === prev) ? prev : eligible[0]?.id || ""));
  }, []);

  const fetchSchools = useCallback(async () => {
    const res = await fetch("/api/admin/schools", { cache: "no-store" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "تعذر تحميل قائمة المدارس");
    return data as { schools?: unknown; eligible_coordinators?: unknown };
  }, []);

  const loadSchools = useCallback(async () => {
    setSchoolsLoading(true);
    setSchoolError("");
    try {
      applySchools(await fetchSchools());
    } catch (err) {
      setSchoolError(err instanceof Error ? err.message : "خطأ في تحميل المدارس");
    } finally {
      setSchoolsLoading(false);
    }
  }, [applySchools, fetchSchools]);

  const fetchParents = useCallback(async () => {
    const res = await fetch("/api/admin/parents", { cache: "no-store" });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "تعذر تحميل حسابات أولياء الأمور");
    return Array.isArray(data.parents) ? (data.parents as ParentAccount[]) : [];
  }, []);

  const loadParents = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setParents(await fetchParents());
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ في التحميل");
    } finally {
      setLoading(false);
    }
  }, [fetchParents]);

  useEffect(() => {
    let alive = true;
    fetchParents()
      .then((list) => {
        if (alive) setParents(list);
      })
      .catch((err) => {
        if (alive) setError(err instanceof Error ? err.message : "خطأ في التحميل");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    fetchSchools()
      .then((data) => {
        if (alive) applySchools(data);
      })
      .catch((err) => {
        if (alive) setSchoolError(err instanceof Error ? err.message : "خطأ في تحميل المدارس");
      })
      .finally(() => {
        if (alive) setSchoolsLoading(false);
      });
    fetch("/api/admin/teacher-classes", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => alive && setClassesFlag(j?.flag ?? null))
      .catch(() => alive && setClassesFlag(null));
    return () => {
      alive = false;
    };
  }, [fetchParents, fetchSchools, applySchools]);

  const toggleClassesFlag = async () => {
    if (classesFlag === null || classesFlag === "env") return;
    setFlagBusy(true);
    setError("");
    try {
      const res = await fetch("/api/admin/teacher-classes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: classesFlag === "off" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "تعذر تغيير حالة ميزة الفصول");
      setClassesFlag(data.flag);
      await loadSchools();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ");
    } finally {
      setFlagBusy(false);
    }
  };

  const handleToggleStatus = async (p: ParentAccount) => {
    const nextStatus = p.status === "active" ? "disabled" : "active";
    await updateStatus(p, nextStatus);
  };

  const updateStatus = (p: ParentAccount, nextStatus: "active" | "disabled") =>
    patchAccount(p, { status: nextStatus });

  const patchAccount = async (
    p: ParentAccount,
    patch: { status?: "active" | "disabled"; role?: "parent" | "teacher" }
  ) => {
    setUpdatingId(p.id);
    setError("");
    try {
      const res = await fetch(`/api/admin/parents/${p.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "تعذر تحديث حالة الحساب");
      await loadParents();
      await loadSchools();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ");
    } finally {
      setUpdatingId(null);
    }
  };

  const handleCreateSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schoolName.trim() || !coordinatorId) return;
    setCreatingSchool(true);
    setSchoolError("");
    setSchoolNotice("");
    try {
      const res = await fetch("/api/admin/schools", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: schoolName.trim(), coordinator_id: coordinatorId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "تعذر إنشاء المدرسة");
      setSchoolName("");
      setSchoolNotice(`تم إنشاء مدرسة «${data.school?.name || ""}» وتعيين منسقها بنجاح ✅`);
      await loadSchools();
    } catch (err) {
      setSchoolError(err instanceof Error ? err.message : "خطأ");
    } finally {
      setCreatingSchool(false);
    }
  };

  const activeCount = parents.filter((p) => p.status === "active").length;
  const pendingCount = parents.filter((p) => p.status === "pending").length;
  const formatMb = (bytes?: number) => `${((bytes || 0) / (1024 * 1024)).toFixed(1)} MB`;
  const totalChildren = parents.reduce((acc, p) => acc + Number(p.children_count || 0), 0);
  const totalWords = parents.reduce((acc, p) => acc + Number(p.words_count || 0), 0);

  return (
    <div className="space-y-6">
      {/* KPI Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
        <div className="tactile-card rounded-2xl p-4 space-y-1">
          <div className="text-xs font-bold text-[#5C6370]">إجمالي أولياء الأمور</div>
          <div className="text-2xl font-extrabold text-[#1F242B]">{parents.length}</div>
        </div>
        <div className="tactile-card rounded-2xl p-4 space-y-1">
          <div className="text-xs font-bold text-[#146B5E]">الحسابات النشطة</div>
          <div className="text-2xl font-extrabold text-[#146B5E]">{activeCount}</div>
        </div>
        <div className="tactile-card rounded-2xl p-4 space-y-1">
          <div className="text-xs font-bold text-[#2457A7]">إجمالي الطلاب</div>
          <div className="text-2xl font-extrabold text-[#2457A7]">{totalChildren}</div>
        </div>
        <div className="tactile-card rounded-2xl p-4 space-y-1">
          <div className="text-xs font-bold text-[#C44A20]">إجمالي الكلمات</div>
          <div className="text-2xl font-extrabold text-[#C44A20]">{totalWords}</div>
        </div>
      </div>

      {/* Teacher classes feature flag (owner only) */}
      <div className="tactile-card rounded-3xl p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-base font-extrabold text-[#1F242B] flex items-center gap-2">
            <School className="w-5 h-5 text-[#146B5E]" aria-hidden="true" />
            ميزة المدرسين والفصول 🏫
          </h3>
          <p className="text-xs font-bold text-[#5C6370] mt-0.5">
            {classesFlag === "env"
              ? "مفعّلة من إعدادات السيرفر (TEACHER_CLASSES=1) ومش هتتقفل من هنا."
              : classesFlag === "setting"
                ? "مفعّلة: المدرسين المعتمدين يقدروا يعملوا فصولهم والطلاب ينضموا بالكود."
                : "مقفولة: شاشات وAPIs الفصول مش شغالة لحد ما تفعّلها."}
          </p>
        </div>
        <button
          type="button"
          disabled={flagBusy || classesFlag === null || classesFlag === "env"}
          onClick={toggleClassesFlag}
          aria-pressed={classesFlag !== "off" && classesFlag !== null}
          className={`px-4 py-2.5 rounded-xl text-xs font-extrabold cursor-pointer min-h-[44px] disabled:opacity-50 ${
            classesFlag === "off" ? "bg-[#146B5E] text-[#FFFDF9]" : "bg-[#C93B3B]/10 text-[#C93B3B]"
          }`}
        >
          {classesFlag === "off" ? "تفعيل الميزة" : "إيقاف الميزة"}
        </button>
      </div>

      {/* Owner School Management (create schools, appoint coordinators, copy join codes) */}
      <section
        className="tactile-card rounded-3xl p-5 sm:p-6 space-y-5 min-w-0"
        aria-label="إدارة المدارس والمنسقين"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-lg font-extrabold text-[#1F242B] flex items-center gap-2">
              <Building2 className="w-5 h-5 text-[#146B5E] shrink-0" aria-hidden="true" />
              <span>إدارة المدارس والمنسقين ({schools.length})</span>
            </h3>
            <p className="text-xs font-bold text-[#5C6370] mt-0.5 leading-relaxed">
              إنشاء المدارس وتعيين منسقيها متاح للمالك فقط. المنسق يُعيَّن من المدرسين المعتمدين غير المرتبطين
              بمدرسة أو طلب انضمام، وباقي المدرسين يطلبون الانضمام بكود المدرسة.
            </p>
          </div>
          <button
            type="button"
            onClick={loadSchools}
            disabled={schoolsLoading}
            className="tactile-btn tactile-btn-soft px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer min-h-[44px]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${schoolsLoading ? "animate-spin" : ""}`} aria-hidden="true" />
            <span>تحديث</span>
          </button>
        </div>

        {classesFlag === "off" && (
          <div className="p-3.5 rounded-2xl bg-[#9A6B16]/10 border border-[#9A6B16]/30 text-xs font-bold text-[#9A6B16]">
            ميزة المدرسين والفصول مقفولة حالياً. فعّلها بالأعلى الأول عشان تقدر تنشئ مدارس جديدة.
          </div>
        )}

        {schoolError && (
          <div
            className="p-3 rounded-2xl bg-[#C93B3B]/10 border border-[#C93B3B]/30 text-xs font-bold text-[#C93B3B]"
            role="alert"
          >
            {schoolError}
          </div>
        )}
        {schoolNotice && (
          <div className="p-3 rounded-2xl bg-[#146B5E]/10 border border-[#146B5E]/30 text-xs font-bold text-[#146B5E]">
            {schoolNotice}
          </div>
        )}

        {/* Create school & appoint coordinator form */}
        <form
          onSubmit={handleCreateSchool}
          className="rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] p-4 space-y-3 min-w-0"
        >
          <h4 className="text-sm font-extrabold text-[#1F242B]">إنشاء مدرسة جديدة وتعيين منسقها</h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="min-w-0">
              <label htmlFor="admin-school-name" className="block text-xs font-extrabold text-[#1F242B] mb-1.5">
                اسم المدرسة
              </label>
              <input
                id="admin-school-name"
                type="text"
                maxLength={100}
                value={schoolName}
                onChange={(e) => setSchoolName(e.target.value)}
                placeholder="مثال: مدرسة النور الابتدائية"
                disabled={classesFlag === "off" || creatingSchool}
                className="w-full min-w-0 px-3.5 py-2.5 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] text-sm font-bold text-[#1F242B] outline-none focus:border-[#146B5E] disabled:opacity-60"
              />
            </div>
            <div className="min-w-0">
              <label htmlFor="admin-school-coordinator" className="block text-xs font-extrabold text-[#1F242B] mb-1.5">
                منسق (مدير) المدرسة
              </label>
              <select
                id="admin-school-coordinator"
                value={coordinatorId}
                onChange={(e) => setCoordinatorId(e.target.value)}
                disabled={classesFlag === "off" || creatingSchool || eligibleCoordinators.length === 0}
                className="w-full min-w-0 px-3.5 py-2.5 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] text-sm font-bold text-[#1F242B] outline-none focus:border-[#146B5E] disabled:opacity-60"
              >
                {eligibleCoordinators.length === 0 ? (
                  <option value="">لا يوجد مدرسون معتمدون بدون مدرسة حالياً</option>
                ) : (
                  eligibleCoordinators.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name || c.email}
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>
          {eligibleCoordinators.length === 0 && (
            <p className="text-xs font-bold text-[#5C6370]">
              اعتمد حساب كمدرس من قائمة الحسابات بالأسفل أولاً عشان يظهر هنا كمنسق متاح.
            </p>
          )}
          <button
            type="submit"
            disabled={
              classesFlag === "off" ||
              creatingSchool ||
              !schoolName.trim() ||
              !coordinatorId ||
              eligibleCoordinators.length === 0
            }
            className="tactile-btn tactile-btn-primary w-full sm:w-auto px-5 py-2.5 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer min-h-[44px] disabled:opacity-50"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>{creatingSchool ? "جاري الإنشاء..." : "إنشاء المدرسة وتعيين المنسق"}</span>
          </button>
        </form>

        {/* Registered schools list */}
        {schoolsLoading && schools.length === 0 ? (
          <div className="h-24 rounded-2xl bg-[#F2EADB] animate-pulse" />
        ) : schools.length === 0 ? (
          <p className="text-sm font-bold text-[#5C6370] rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] p-4">
            لسه مفيش مدارس مسجّلة. أنشئ أول مدرسة وعيّن منسقها من النموذج بالأعلى.
          </p>
        ) : (
          <div className="space-y-3">
            {schools.map((s) => (
              <div
                key={s.id}
                className="p-4 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] flex flex-wrap items-center justify-between gap-3 min-w-0"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-extrabold text-sm sm:text-base text-[#1F242B] break-words">
                      🏫 {s.name}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                        s.code_active
                          ? "bg-[#146B5E]/12 text-[#146B5E]"
                          : "bg-[#C93B3B]/15 text-[#C93B3B]"
                      }`}
                    >
                      {s.code_active ? "الكود شغال" : "الكود ملغي"}
                    </span>
                  </div>
                  <div className="text-xs font-bold text-[#5C6370] break-words">
                    المنسق: <span className="text-[#1F242B]">{s.coordinator_name}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold text-[#5C6370]">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#FFFDF9] border border-[#E4D9C8]">
                      <Users className="w-3 h-3 text-[#146B5E]" aria-hidden="true" />
                      {s.members_count} مدرس معتمد
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#FFFDF9] border border-[#E4D9C8]">
                      <Hourglass className="w-3 h-3 text-[#9A6B16]" aria-hidden="true" />
                      {s.pending_requests_count} طلب قيد المراجعة
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#FFFDF9] border border-[#E4D9C8]">
                      <School className="w-3 h-3 text-[#2457A7]" aria-hidden="true" />
                      {s.classes_count} فصل
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <div className="rounded-xl bg-[#FFFDF9] border border-dashed border-[#146B5E]/50 px-3 py-1.5 text-center">
                    <div className="text-[10px] font-bold text-[#5C6370]">كود المدرسة</div>
                    <div className="text-sm font-extrabold tracking-[0.18em] text-[#146B5E] font-mono" dir="ltr">
                      {s.join_code}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(s.join_code).catch(() => {});
                      setCopiedSchoolId(s.id);
                      setTimeout(() => setCopiedSchoolId((cur) => (cur === s.id ? "" : cur)), 1800);
                    }}
                    className="tactile-btn tactile-btn-soft px-3.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer min-h-[44px]"
                  >
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{copiedSchoolId === s.id ? "اتنسخ ✓" : "نسخ الكود"}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {pendingCount > 0 && (
        <div className="p-4 rounded-2xl bg-[#9A6B16]/10 border border-[#9A6B16]/30 text-sm font-bold text-[#9A6B16] flex items-center gap-2">
          <Hourglass className="w-4 h-4 shrink-0" />
          <span>يوجد {pendingCount} حساب جديد في انتظار موافقتك. راجع القائمة بالأسفل.</span>
        </div>
      )}

      {/* List Header */}
      <div className="tactile-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-extrabold text-[#1F242B] flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-[#2457A7]" />
              <span>حسابات أولياء الأمور المسجلين</span>
            </h3>
            <p className="text-xs text-[#5C6370] mt-0.5">
              يمكنك متابعة استهلاك كل حساب وتفعيل أو تعطيل دخول أي ولي أمر فوراً.
            </p>
          </div>

          <button
            type="button"
            onClick={loadParents}
            disabled={loading}
            className="tactile-btn tactile-btn-soft px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>تحديث</span>
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-2xl bg-[#C93B3B]/10 border border-[#C93B3B]/30 text-xs font-bold text-[#C93B3B]">
            {error}
          </div>
        )}

        {loading && parents.length === 0 ? (
          <div className="h-32 rounded-2xl bg-[#F2EADB] animate-pulse" />
        ) : (
          <div className="space-y-3">
            {parents.map((p) => {
              const isOwner = p.role === "owner";
              const isDisabled = p.status === "disabled";
              const isPending = p.status === "pending";
              const initial = (p.name || p.email || "م").trim().charAt(0).toUpperCase();

              return (
                <div
                  key={p.id}
                  className={`p-4 rounded-2xl border flex flex-wrap items-center justify-between gap-3 ${
                    isDisabled
                      ? "bg-[#C93B3B]/5 border-[#C93B3B]/25 opacity-80"
                      : isPending
                        ? "bg-[#9A6B16]/5 border-[#9A6B16]/30"
                        : "bg-[#FAF6EE] border-[#E4D9C8]"
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-2xl bg-[#1F242B] text-[#FFFDF9] font-extrabold text-base flex items-center justify-center shrink-0">
                      {initial}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-extrabold text-sm sm:text-base text-[#1F242B] truncate">
                          {p.name || "ولي أمر"}
                        </span>
                        {isOwner ? (
                          <span className="px-2 py-0.5 rounded-full bg-[#146B5E] text-[#FFFDF9] text-[10px] font-extrabold">
                            المالك (أنت)
                          </span>
                        ) : p.role === "teacher" ? (
                          <span className="px-2 py-0.5 rounded-full bg-[#7A4FB5]/12 text-[#7A4FB5] text-[10px] font-extrabold">
                            مدرس 🏫
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-[#2457A7]/12 text-[#2457A7] text-[10px] font-bold">
                            ولي أمر
                          </span>
                        )}
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            isDisabled
                              ? "bg-[#C93B3B]/15 text-[#C93B3B]"
                              : isPending
                                ? "bg-[#9A6B16]/15 text-[#9A6B16]"
                                : "bg-[#146B5E]/12 text-[#146B5E]"
                          }`}
                        >
                          {isDisabled ? "معطّل" : isPending ? "في انتظار الموافقة" : "نشط"}
                        </span>
                      </div>
                      <div className="text-xs text-[#5C6370] font-mono truncate" dir="ltr">
                        {p.email}
                      </div>
                      <div className="flex flex-wrap items-center gap-3 mt-1 text-[11px] font-bold text-[#5C6370]">
                        <span className="inline-flex items-center gap-1">
                          <Users className="w-3 h-3" />
                          {p.children_count || 0} طالب
                        </span>
                        <span>•</span>
                        <span>{p.folders_count || 0} مجلد</span>
                        <span>•</span>
                        <span className="inline-flex items-center gap-1">
                          <BookOpen className="w-3 h-3" />
                          {p.words_count || 0} كلمة
                        </span>
                        <span>•</span>
                        <span className="inline-flex items-center gap-1">
                          <HardDrive className="w-3 h-3" />
                          {formatMb(p.media_bytes)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {!isOwner && isPending && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={updatingId === p.id}
                        onClick={() => updateStatus(p, "active")}
                        className="px-3.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 bg-[#146B5E] text-[#FFFDF9]"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>موافقة وتفعيل</span>
                      </button>
                      <button
                        type="button"
                        disabled={updatingId === p.id}
                        onClick={() => patchAccount(p, { role: "teacher", status: "active" })}
                        className="px-3.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 bg-[#7A4FB5] text-[#FFFDF9]"
                      >
                        <GraduationCap className="w-3.5 h-3.5" />
                        <span>اعتماد كمدرس</span>
                      </button>
                      <button
                        type="button"
                        disabled={updatingId === p.id}
                        onClick={() => updateStatus(p, "disabled")}
                        className="px-3.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 bg-[#C93B3B]/10 text-[#C93B3B] hover:bg-[#C93B3B]/20"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        <span>رفض</span>
                      </button>
                    </div>
                  )}
                  {!isOwner && !isPending && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={updatingId === p.id}
                        onClick={() =>
                          patchAccount(
                            p,
                            p.role === "teacher"
                              ? { role: "parent", status: "active" }
                              : { role: "teacher", status: "active" }
                          )
                        }
                        className="px-3.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 bg-[#7A4FB5]/10 text-[#7A4FB5] hover:bg-[#7A4FB5]/20 min-h-[44px]"
                      >
                        <GraduationCap className="w-3.5 h-3.5" />
                        <span>{p.role === "teacher" ? "إرجاع ولي أمر" : "اعتماد كمدرس"}</span>
                      </button>
                    <button
                      type="button"
                      disabled={updatingId === p.id}
                      onClick={() => handleToggleStatus(p)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                        isDisabled
                          ? "bg-[#146B5E] text-[#FFFDF9]"
                          : "bg-[#C93B3B]/10 text-[#C93B3B] hover:bg-[#C93B3B]/20"
                      }`}
                    >
                      {isDisabled ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>تفعيل الحساب</span>
                        </>
                      ) : (
                        <>
                          <Ban className="w-3.5 h-3.5" />
                          <span>تعطيل الحساب</span>
                        </>
                      )}
                    </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
