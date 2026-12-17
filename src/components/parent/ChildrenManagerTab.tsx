"use client";

import React, { useState } from "react";
import {
  Check,
  Edit3,
  Eye,
  EyeOff,
  FilePlus,
  KeyRound,
  Library,
  Plus,
  Mic,
  Sparkles,
  ShieldCheck,
  Star,
  Trash2,
  UserCheck,
  Users,
} from "lucide-react";
import type { ChildProfile } from "@/lib/types";
import { useApp } from "../AppProvider";
import { GradePicker } from "./GradePicker";
import { ChildAvatarBadge } from "../ChildAvatarBadge";
import { CHILD_AVATAR_OPTIONS } from "@/lib/child-avatars";
import { ChildProfileFields } from "../ChildProfileFields";
import { ageLabelAr, genderLabelAr, type ChildGender } from "@/lib/child-profile-core";

const COLORS = ["#C44A20", "#2457A7", "#146B5E", "#9A6B16", "#B85C38", "#7A3E9D"];

export function ChildrenManagerTab({
  onChildChanged,
}: {
  onChildChanged: () => Promise<void>;
}) {
  const { childrenList, activeChild, selectChild, refreshState } = useApp();

  // Add new child form
  const [name, setName] = useState("");
  const [gradeLevel, setGradeLevel] = useState("الصف الرابع الابتدائي");
  const [avatar, setAvatar] = useState("🦁");
  const [color, setColor] = useState("#C44A20");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showAddPassword, setShowAddPassword] = useState(false);
  const [createStarterFolders, setCreateStarterFolders] = useState(true);
  const [gender, setGender] = useState<ChildGender | null>(null);
  const [birthDate, setBirthDate] = useState("");
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState("");

  // Edit existing child
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editGrade, setEditGrade] = useState("");
  const [editAvatar, setEditAvatar] = useState("🦁");
  const [editUsername, setEditUsername] = useState("");
  const [editPassword, setEditPassword] = useState("");
  const [showEditPassword, setShowEditPassword] = useState(false);
  const [editCanUploadLectures, setEditCanUploadLectures] = useState(false);
  const [editCanAddSources, setEditCanAddSources] = useState(true);
  const [editCanGenerateAi, setEditCanGenerateAi] = useState(false);
  const [editGender, setEditGender] = useState<ChildGender | null>(null);
  const [editBirthDate, setEditBirthDate] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [togglingUploadId, setTogglingUploadId] = useState<string | null>(null);
  const [togglingSourcesId, setTogglingSourcesId] = useState<string | null>(null);
  const [togglingGenerateId, setTogglingGenerateId] = useState<string | null>(null);

  const handleAddChild = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setAdding(true);
    setError("");
    try {
      const res = await fetch("/api/children", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          grade_level: gradeLevel,
          avatar,
          color,
          username: username.trim() || undefined,
          password: password || undefined,
          createStarterFolders,
          gender,
          birth_date: birthDate || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "تعذر إضافة الطفل");
      setName("");
      setGender(null);
      setBirthDate("");
      setUsername("");
      setPassword("");
      await refreshState();
      if (data.child?.id) {
        await selectChild(data.child.id);
      }
      await onChildChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ");
    } finally {
      setAdding(false);
    }
  };

  const startEdit = (child: ChildProfile) => {
    setError("");
    setEditingId(child.id);
    setEditName(child.name);
    setEditGrade(child.grade_level);
    setEditAvatar(child.avatar || "🦁");
    setEditUsername(child.username || "");
    setEditPassword("");
    setShowEditPassword(false);
    setEditCanUploadLectures(Boolean(child.can_upload_lectures));
    setEditCanAddSources(child.can_add_sources !== false);
    setEditCanGenerateAi(Boolean(child.can_generate_ai));
    setEditGender(child.gender ?? null);
    setEditBirthDate(child.birth_date || "");
  };

  const handleSaveEdit = async (id: string) => {
    setSavingEdit(true);
    setError("");
    try {
      const res = await fetch(`/api/children/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editName,
          grade_level: editGrade,
          avatar: editAvatar,
          username: editUsername.trim(),
          ...(editPassword ? { password: editPassword } : {}),
          can_upload_lectures: editCanUploadLectures,
          can_add_sources: editCanAddSources,
          can_generate_ai: editCanGenerateAi,
          gender: editGender,
          birth_date: editBirthDate || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "تعذر تعديل ملف الطفل");
        return;
      }
      setEditingId(null);
      setEditPassword("");
      await refreshState();
      await onChildChanged();
    } catch {
      setError("حدث خطأ أثناء حفظ التعديلات");
    } finally {
      setSavingEdit(false);
    }
  };


  const toggleLectureUpload = async (child: ChildProfile, enabled: boolean) => {
    setTogglingUploadId(child.id);
    setError("");
    try {
      const res = await fetch(`/api/children/${child.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ can_upload_lectures: enabled }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "تعذر حفظ الصلاحية");
      await refreshState();
      await onChildChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر حفظ الصلاحية");
    } finally {
      setTogglingUploadId(null);
    }
  };

  const toggleAddSources = async (child: ChildProfile, enabled: boolean) => {
    setTogglingSourcesId(child.id);
    setError("");
    try {
      const res = await fetch(`/api/children/${child.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ can_add_sources: enabled }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "تعذر حفظ الصلاحية");
      await refreshState();
      await onChildChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر حفظ الصلاحية");
    } finally {
      setTogglingSourcesId(null);
    }
  };

  const toggleGenerateAi = async (child: ChildProfile, enabled: boolean) => {
    setTogglingGenerateId(child.id);
    setError("");
    try {
      const res = await fetch(`/api/children/${child.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ can_generate_ai: enabled }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "تعذر حفظ الصلاحية");
      await refreshState();
      await onChildChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر حفظ الصلاحية");
    } finally {
      setTogglingGenerateId(null);
    }
  };

  const handleClearCredentials = async (child: ChildProfile) => {
    if (
      !confirm(
        `هل تريد إلغاء حساب دخول "${child.name}"؟ لن يُطلب منه اسم مستخدم أو كلمة مرور حتى تضيفها مجدداً.`
      )
    ) {
      return;
    }
    setSavingEdit(true);
    setError("");
    try {
      const res = await fetch(`/api/children/${child.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clearCredentials: true }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "تعذر إلغاء حساب الدخول");
        return;
      }
      setEditingId(null);
      await refreshState();
      await onChildChanged();
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteChild = async (child: ChildProfile) => {
    if (
      !confirm(
        `هل أنت متأكد من حذف ملف "${child.name}"؟ سيتم حذف جميع مجلداته وكلماته واختباراته نهائياً.`
      )
    ) {
      return;
    }
    const res = await fetch(`/api/children/${child.id}`, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "تعذر حذف الطفل");
      return;
    }
    await refreshState();
    await onChildChanged();
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Existing Children Cards */}
      <div className="lg:col-span-7 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-extrabold text-[#1F242B] flex items-center gap-2">
            <Users className="w-5 h-5 text-[#2457A7]" />
            <span>ملفات الأطفال المسجلين ({childrenList.length})</span>
          </h3>
        </div>

        <div className="p-3.5 rounded-2xl bg-[#2457A7]/8 border border-[#2457A7]/20 text-xs text-[#1F242B] flex items-start gap-2.5 leading-relaxed">
          <ShieldCheck className="w-4 h-4 text-[#2457A7] shrink-0 mt-0.5" />
          <span>
            عند تعيين <strong>اسم مستخدم وكلمة مرور</strong> لأي طالب، يُفتح التطبيق بشاشة دخول
            مستقلة ولا يرى كل طالب إلا ملفاته ومجلداته وكلماته فقط.
          </span>
        </div>

        {childrenList.some((c) => !c.gender || !c.birth_date) && (
          <div className="p-3.5 rounded-2xl bg-[#9A6B16]/10 border border-[#9A6B16]/30 text-xs text-[#1F242B] leading-relaxed" data-testid="children-profile-missing-banner">
            <strong>تعبئة مرة واحدة:</strong> فيه طلاب لسه من غير جنس أو تاريخ ميلاد.
            دوس <strong>تعديل</strong> (القلم) عند كل طالب واملأ «ولد ولا بنت» وتاريخ
            الميلاد، وبعدها رفيق/رفيقة والعمر هيتظبطوا لوحدهم.
          </div>
        )}

        {error && (
          <div className="p-3 rounded-2xl bg-[#C93B3B]/10 border border-[#C93B3B]/30 text-xs font-bold text-[#C93B3B]">
            {error}
          </div>
        )}

        <div className="space-y-3">
          {childrenList.map((child) => {
            const isCurrent = child.id === activeChild?.id;
            const isEditing = editingId === child.id;

            return (
              <div
                key={child.id}
                className={`tactile-card rounded-3xl p-5 space-y-3 ${
                  isCurrent ? "border-2 border-[#146B5E]" : ""
                }`}
              >
                {isEditing ? (
                  <div className="space-y-3">
                    <div className="space-y-2.5">
                      <input
                        type="text"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="w-full px-3.5 py-2 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] text-sm font-bold"
                        placeholder="اسم الطفل"
                      />
                      <GradePicker value={editGrade} onChange={setEditGrade} compact />
                    </div>
                    <ChildProfileFields
                      idPrefix="edit-child"
                      name={editName}
                      gender={editGender}
                      birthDate={editBirthDate}
                      onGenderChange={setEditGender}
                      onBirthDateChange={setEditBirthDate}
                    />
                    <div className="p-3 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] space-y-2">
                      <div className="text-[11px] font-bold text-[#5C6370] flex items-center gap-1.5">
                        <KeyRound className="w-3.5 h-3.5 text-[#2457A7]" />
                        <span>حساب دخول الطالب</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <input
                          type="text"
                          dir="ltr"
                          value={editUsername}
                          onChange={(e) => setEditUsername(e.target.value)}
                          className="px-3.5 py-2 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] text-sm font-bold text-left"
                          placeholder="اسم المستخدم (مثل ahmed)"
                        />
                        <div className="relative">
                          <input
                            type={showEditPassword ? "text" : "password"}
                            dir="ltr"
                            value={editPassword}
                            onChange={(e) => setEditPassword(e.target.value)}
                            className="w-full pl-9 pr-3.5 py-2 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] text-sm font-bold text-left"
                            placeholder={
                              child.has_password
                                ? "كلمة مرور جديدة (اتركها فارغة للإبقاء)"
                                : "كلمة المرور (4+ أحرف)"
                            }
                          />
                          <button
                            type="button"
                            onClick={() => setShowEditPassword((v) => !v)}
                            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#5C6370] cursor-pointer"
                            aria-label="إظهار أو إخفاء كلمة المرور"
                          >
                            {showEditPassword ? (
                              <EyeOff className="w-4 h-4" />
                            ) : (
                              <Eye className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                    <label className="flex items-center gap-3 min-h-[44px] rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] px-3.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editCanUploadLectures}
                        onChange={(e) => setEditCanUploadLectures(e.target.checked)}
                        className="w-5 h-5 accent-[#C44A20] shrink-0"
                      />
                      <Mic className="w-4 h-4 text-[#C44A20] shrink-0" />
                      <span className="text-sm font-bold text-[#1F242B]">يقدر يرفع محاضرات صوتية</span>
                    </label>
                    <label className="flex items-center gap-3 min-h-[44px] rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] px-3.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editCanAddSources}
                        onChange={(e) => setEditCanAddSources(e.target.checked)}
                        className="w-5 h-5 accent-[#C44A20] shrink-0"
                      />
                      <FilePlus className="w-4 h-4 text-[#C44A20] shrink-0" />
                      <span className="text-sm font-bold text-[#1F242B]">يقدر يضيف مصادر (PDF وصور)</span>
                    </label>
                    <label className="flex items-center gap-3 min-h-[44px] rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] px-3.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editCanGenerateAi}
                        onChange={(e) => setEditCanGenerateAi(e.target.checked)}
                        className="w-5 h-5 accent-[#C44A20] shrink-0"
                      />
                      <Sparkles className="w-4 h-4 text-[#C44A20] shrink-0" />
                      <span className="text-sm font-bold text-[#1F242B]">يقدر يعمل توليد بالذكاء الاصطناعي</span>
                    </label>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {CHILD_AVATAR_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          title={opt.label}
                          aria-label={opt.label}
                          aria-pressed={editAvatar === opt.value}
                          onClick={() => setEditAvatar(opt.value)}
                          className={`w-11 h-11 rounded-xl flex items-center justify-center cursor-pointer transition-all ${
                            editAvatar === opt.value
                              ? "bg-[#146B5E]/15 ring-2 ring-[#146B5E]"
                              : "bg-[#F2EADB] hover:bg-[#E4D9C8]"
                          }`}
                        >
                          <ChildAvatarBadge avatar={opt.value} size="md" />
                        </button>
                      ))}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={savingEdit}
                        onClick={() => handleSaveEdit(child.id)}
                        className="tactile-btn tactile-btn-teal px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>{savingEdit ? "جاري الحفظ..." : "حفظ"}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="tactile-btn tactile-btn-soft px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
                      >
                        إلغاء
                      </button>
                      {child.has_password && (
                        <button
                          type="button"
                          disabled={savingEdit}
                          onClick={() => handleClearCredentials(child)}
                          className="px-3 py-2 rounded-xl text-xs font-bold text-[#C93B3B] hover:bg-[#C93B3B]/10 cursor-pointer mr-auto"
                        >
                          إلغاء حساب الدخول
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3.5">
                      <div
                        className="w-14 h-14 rounded-2xl flex items-center justify-center shrink-0 p-1.5"
                        style={{ backgroundColor: `${child.color || "#C44A20"}1F` }}
                      >
                        <ChildAvatarBadge avatar={child.avatar} size="fill" label={child.name} />
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-lg font-extrabold text-[#1F242B]">{child.name}</span>
                          {isCurrent && (
                            <span className="px-2 py-0.5 rounded-full bg-[#146B5E]/12 text-[#146B5E] text-[11px] font-bold">
                              المحدد حالياً
                            </span>
                          )}
                          {child.username && child.has_password ? (
                            <span
                              dir="ltr"
                              className="px-2 py-0.5 rounded-full bg-[#2457A7]/10 text-[#2457A7] text-[11px] font-bold inline-flex items-center gap-1"
                            >
                              <KeyRound className="w-3 h-3" />
                              <span>@{child.username}</span>
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full bg-[#9A6B16]/12 text-[#9A6B16] text-[11px] font-bold">
                              بدون حساب دخول
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-[#5C6370] font-semibold">
                          {child.grade_level || "بدون صف محدد"}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          {child.gender ? (
                            <span className="px-2 py-0.5 rounded-full bg-[#7A4FB5]/12 text-[#7A4FB5] text-[11px] font-extrabold">
                              {genderLabelAr(child.gender)}
                              {child.birth_date && ageLabelAr(child.birth_date)
                                ? ` • العمر ${ageLabelAr(child.birth_date)}`
                                : ""}
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full bg-[#9A6B16]/15 text-[#9A6B16] text-[11px] font-extrabold">
                              الجنس والعمر لسه ما اتعبّوش — دوس تعديل
                            </span>
                          )}
                          {child.gender && !child.birth_date && (
                            <span className="px-2 py-0.5 rounded-full bg-[#9A6B16]/15 text-[#9A6B16] text-[11px] font-extrabold">
                              تاريخ الميلاد لسه ما اتعبّاش
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] font-bold text-[#5C6370]">
                          <span>{child.folders_count || 0} مجلد</span>
                          <span>•</span>
                          <span>{child.words_count || 0} كلمة</span>
                          <span>•</span>
                          <span className="text-[#9A6B16] inline-flex items-center gap-0.5">
                            {child.total_stars || 0} <Star className="w-3 h-3 fill-[#E6A817] text-[#E6A817]" />
                          </span>
                        </div>
                        <label className="mt-2 flex items-center gap-2 min-h-[44px] cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={Boolean(child.can_upload_lectures)}
                            disabled={togglingUploadId === child.id}
                            onChange={(e) => toggleLectureUpload(child, e.target.checked)}
                            className="w-5 h-5 accent-[#C44A20] shrink-0"
                          />
                          <Mic className="w-4 h-4 text-[#C44A20] shrink-0" />
                          <span className="text-xs font-bold text-[#1F242B]">يقدر يرفع محاضرات صوتية</span>
                        </label>
                        <label className="flex items-center gap-2 min-h-[44px] cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={child.can_add_sources !== false}
                            disabled={togglingSourcesId === child.id}
                            onChange={(e) => toggleAddSources(child, e.target.checked)}
                            className="w-5 h-5 accent-[#C44A20] shrink-0"
                          />
                          <FilePlus className="w-4 h-4 text-[#C44A20] shrink-0" />
                          <span className="text-xs font-bold text-[#1F242B]">يقدر يضيف مصادر (PDF وصور)</span>
                        </label>
                        <label className="flex items-center gap-2 min-h-[44px] cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={Boolean(child.can_generate_ai)}
                            disabled={togglingGenerateId === child.id}
                            onChange={(e) => toggleGenerateAi(child, e.target.checked)}
                            className="w-5 h-5 accent-[#C44A20] shrink-0"
                          />
                          <Sparkles className="w-4 h-4 text-[#C44A20] shrink-0" />
                          <span className="text-xs font-bold text-[#1F242B]">يقدر يعمل توليد بالذكاء الاصطناعي</span>
                        </label>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {!isCurrent && (
                        <button
                          type="button"
                          onClick={() => selectChild(child.id)}
                          className="tactile-btn tactile-btn-soft px-3.5 py-2 rounded-xl text-xs font-bold text-[#146B5E] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <UserCheck className="w-3.5 h-3.5" />
                          <span>إدارة ملفه</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => startEdit(child)}
                        className="p-2 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] text-[#5C6370] hover:text-[#1F242B] cursor-pointer"
                        title="تعديل"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      {childrenList.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleDeleteChild(child)}
                          className="p-2 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] text-[#C93B3B] hover:bg-[#C93B3B]/10 cursor-pointer"
                          title="حذف ملف الطفل"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Add New Child Form */}
      <form onSubmit={handleAddChild} className="lg:col-span-5 tactile-card rounded-3xl p-5 sm:p-6 space-y-4 h-fit">
        <h3 className="text-lg font-extrabold text-[#1F242B] flex items-center gap-2">
          <Plus className="w-5 h-5 text-[#C44A20]" />
          <span>إضافة طفل جديد (بملف منفصل تماماً)</span>
        </h3>

        <div>
          <label className="block text-xs font-bold text-[#1F242B] mb-1.5">اسم الطفل</label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="مثال: سلمى أو يوسف"
            className="w-full px-4 py-2.5 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] text-sm font-bold outline-none focus:border-[#2457A7]"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-[#1F242B] mb-1.5">الصف الدراسي</label>
          <GradePicker value={gradeLevel} onChange={setGradeLevel} />
          <p className="text-[11px] text-[#146B5E] font-bold mt-1.5 flex items-start gap-1.5">
            <Library className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
            <span>الكتب والمحتوى مشتركين لكل طلاب نفس الصف: لو الصف ده عنده كتب جاهزة هتظهر للطالب فوراً من غير توليد جديد.</span>
          </p>
        </div>

        <ChildProfileFields
          idPrefix="add-child"
          name={name}
          gender={gender}
          birthDate={birthDate}
          onGenderChange={setGender}
          onBirthDateChange={setBirthDate}
        />

        <div className="p-3.5 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] space-y-2.5">
          <div className="text-xs font-extrabold text-[#1F242B] flex items-center gap-1.5">
            <KeyRound className="w-3.5 h-3.5 text-[#2457A7]" />
            <span>بيانات دخول الطالب (لعزل ملفاته)</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold text-[#5C6370] mb-1">اسم المستخدم</label>
              <input
                type="text"
                dir="ltr"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="youssef"
                className="w-full px-3 py-2 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] text-sm font-bold text-left outline-none focus:border-[#2457A7]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#5C6370] mb-1">كلمة المرور</label>
              <div className="relative">
                <input
                  type={showAddPassword ? "text" : "password"}
                  dir="ltr"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="4+ أحرف أو أرقام"
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] text-sm font-bold text-left outline-none focus:border-[#2457A7]"
                />
                <button
                  type="button"
                  onClick={() => setShowAddPassword((v) => !v)}
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#5C6370] cursor-pointer"
                  aria-label="إظهار أو إخفاء كلمة المرور"
                >
                  {showAddPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold text-[#1F242B] mb-1.5">اختر شخصية الطفل</label>
          <div className="flex flex-wrap gap-2">
            {CHILD_AVATAR_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                title={opt.label}
                aria-label={opt.label}
                aria-pressed={avatar === opt.value}
                onClick={() => setAvatar(opt.value)}
                className={`w-11 h-11 rounded-xl flex items-center justify-center transition-all cursor-pointer ${
                  avatar === opt.value
                    ? "bg-[#146B5E]/15 ring-2 ring-[#146B5E] scale-105"
                    : "bg-[#F2EADB] hover:bg-[#E4D9C8]"
                }`}
              >
                <ChildAvatarBadge avatar={opt.value} size="md" />
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold text-[#1F242B] mb-1.5">لون الملف</label>
          <div className="flex flex-wrap gap-2">
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                className={`w-8 h-8 rounded-full border-2 cursor-pointer ${
                  color === c ? "border-[#1F242B] scale-110" : "border-transparent"
                }`}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
        </div>

        <label className="flex items-center gap-2 p-3 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] cursor-pointer text-xs font-bold text-[#1F242B]">
          <input
            type="checkbox"
            checked={createStarterFolders}
            onChange={(e) => setCreateStarterFolders(e.target.checked)}
            className="w-4 h-4 accent-[#146B5E]"
          />
          <span>إنشاء مجلدات المواد الأساسية تلقائياً (لو مكتبة الصف لسه فاضية)</span>
        </label>

        <button
          type="submit"
          disabled={adding || !name.trim()}
          className="w-full tactile-btn tactile-btn-primary py-3 rounded-2xl text-sm font-bold cursor-pointer disabled:opacity-50"
        >
          {adding ? "جاري الإنشاء..." : "إضافة الطفل وفتح ملفه"}
        </button>
      </form>
    </div>
  );
}
