"use client";

import React, { useEffect, useState } from "react";
import { Check, Download, FlaskConical, KeyRound, LogOut, Save, Shapes, ShieldCheck, Trash2, Turtle, Volume2, DatabaseBackup, Settings } from "lucide-react";
import { speakEnglish } from "@/lib/tts";
import { useApp } from "../AppProvider";
import { postToServiceWorker } from "@/lib/pwa-client";

export function SettingsTab({ onLogout }: { onLogout: () => void }) {
  const { settings, isOwner, refreshState } = useApp();
  const [childName, setChildName] = useState(settings.childName);
  const [geminiApiKeys, setGeminiApiKeys] = useState("");
  const [keysMode, setKeysMode] = useState<"append" | "replace">("append");
  const [geminiExtractModel, setGeminiExtractModel] = useState(
    settings.geminiExtractModel || settings.geminiModel || "gemini-helium"
  );
  const [geminiSmartModel, setGeminiSmartModel] = useState(
    settings.geminiSmartModel || "gemini-helium"
  );
  const [ttsAccent, setTtsAccent] = useState<"en-US" | "en-GB">(settings.ttsAccent);
  const [soundEnabled, setSoundEnabled] = useState(settings.soundEnabled);
  const [battleEnabled, setBattleEnabled] = useState(settings.battleEnabled);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState("");

  const [newPin, setNewPin] = useState("");
  const [pinMsg, setPinMsg] = useState("");
  const [labFlag, setLabFlag] = useState<"env" | "setting" | "off" | null>(null);
  const [labFlagBusy, setLabFlagBusy] = useState(false);
  const [kgFlag, setKgFlag] = useState<"env" | "setting" | "off" | null>(null);
  const [kgFlagBusy, setKgFlagBusy] = useState(false);

  useEffect(() => {
    if (!isOwner) return;
    fetch("/api/science-lab/flag", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j?.flag) setLabFlag(j.flag);
      })
      .catch(() => null);
    fetch("/api/kg/flag", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j?.flag) setKgFlag(j.flag);
      })
      .catch(() => null);
  }, [isOwner]);

  const toggleScienceLabFlag = async (on: boolean) => {
    setLabFlagBusy(true);
    try {
      const r = await fetch("/api/science-lab/flag", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ everyone: on }),
      });
      if (r.ok) {
        const j = await r.json();
        setLabFlag(j.flag);
      }
    } finally {
      setLabFlagBusy(false);
    }
  };

  const toggleKgFlag = async (on: boolean) => {
    setKgFlagBusy(true);
    try {
      const r = await fetch("/api/kg/flag", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ everyone: on }),
      });
      if (r.ok) {
        const j = await r.json();
        setKgFlag(j.flag);
      }
    } finally {
      setKgFlagBusy(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg("");
    try {
      const payload: Record<string, unknown> = {
        ttsAccent,
        soundEnabled,
        battleEnabled,
      };
      if (isOwner) {
        payload.childName = childName;
        payload.geminiApiKeys = geminiApiKeys.trim() || undefined;
        payload.keysMode = keysMode;
        payload.geminiExtractModel = geminiExtractModel;
        payload.geminiSmartModel = geminiSmartModel;
        payload.geminiModel = geminiExtractModel;
      }

      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error("تعذر حفظ الإعدادات");
      setGeminiApiKeys("");
      await refreshState();
      setSavedMsg("تم حفظ الإعدادات بنجاح");
    } catch (err) {
      setSavedMsg(err instanceof Error ? err.message : "خطأ");
    } finally {
      setSaving(false);
    }
  };

  const handleClearDbKeys = async () => {
    setSaving(true);
    setSavedMsg("");
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ keysMode: "clear" }),
      });
      if (res.ok) {
        await refreshState();
        setSavedMsg("تم مسح المفاتيح المضافة من الواجهة (الاعتماد الآن على .env فقط)");
      }
    } finally {
      setSaving(false);
    }
  };

  const handleChangePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinMsg("");
    const res = await fetch("/api/auth/parent", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "change_pin", newPin }),
    });
    const data = await res.json();
    if (!res.ok) {
      setPinMsg(data.error || "تعذر تغيير الرقم السري");
    } else {
      setNewPin("");
      setPinMsg("تم تحديث الرقم السري بنجاح");
      await refreshState();
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* Main Settings */}
      <form onSubmit={handleSaveSettings} className="tactile-card rounded-3xl p-5 sm:p-6 space-y-4">
        <h3 className="text-lg font-extrabold text-[#1F242B] flex items-center gap-2">
          {isOwner ? <Settings className="w-5 h-5 text-[#2457A7]" aria-hidden="true" /> : <Volume2 className="w-5 h-5 text-[#2457A7]" aria-hidden="true" />}
          {isOwner ? "إعدادات التطبيق والذكاء الاصطناعي" : "إعدادات الصوت والنطق"}
        </h3>

        {isOwner ? (
          <>
            <div>
              <label className="block text-xs font-bold text-[#1F242B] mb-1.5">اسم الطفل</label>
              <input
                type="text"
                value={childName}
                onChange={(e) => setChildName(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] text-sm font-bold outline-none focus:border-[#2457A7]"
              />
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="block text-xs font-bold text-[#1F242B]">
                  مفاتيح Google Gemini API (يدعم التبديل التلقائي بين عدة مفاتيح)
                </label>
                <span className="px-2.5 py-0.5 rounded-full bg-[#146B5E]/12 text-[#146B5E] text-[11px] font-bold">
                  {settings.geminiKeysCount} {settings.geminiKeysCount === 1 ? "مفتاح نشط" : "مفاتيح نشطة"}
                </span>
              </div>

              {settings.maskedKeys.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {settings.maskedKeys.map((mk, idx) => (
                    <span
                      key={idx}
                      dir="ltr"
                      className="px-2.5 py-1 rounded-lg bg-[#F2EADB] border border-[#E4D9C8] text-[11px] font-mono font-bold text-[#1F242B]"
                    >
                      #{idx + 1} {mk}
                    </span>
                  ))}
                </div>
              )}

              <textarea
                rows={3}
                value={geminiApiKeys}
                onChange={(e) => setGeminiApiKeys(e.target.value)}
                placeholder={"أدخل مفتاحاً أو أكثر (كل مفتاح في سطر أو مفصول بفاصلة):\nAIzaSy...\nAIzaSy..."}
                dir="ltr"
                className="w-full px-4 py-2.5 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] text-xs font-mono outline-none focus:border-[#2457A7]"
              />

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold">
                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-1 cursor-pointer">
                    <input
                      type="radio"
                      checked={keysMode === "append"}
                      onChange={() => setKeysMode("append")}
                      className="accent-[#146B5E]"
                    />
                    <span>إضافة فوق المفاتيح الحالية</span>
                  </label>
                  <label className="flex items-center gap-1 cursor-pointer">
                    <input
                      type="radio"
                      checked={keysMode === "replace"}
                      onChange={() => setKeysMode("replace")}
                      className="accent-[#C44A20]"
                    />
                    <span>استبدال المفاتيح المضافة</span>
                  </label>
                </div>

                <button
                  type="button"
                  onClick={handleClearDbKeys}
                  className="text-[#C93B3B] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>مسح مفاتيح الواجهة</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-[#1F242B] mb-1.5">
                  موديل الاستخراج من PDF والصور
                </label>
                <select
                  value={geminiExtractModel}
                  onChange={(e) => setGeminiExtractModel(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] text-sm font-bold outline-none focus:border-[#2457A7]"
                >
                  <option value="gemini-helium">Gemini Helium (الأحدث — الافتراضي للاستخراج)</option>
                  <option value="gemini-3.8-flash">Gemini 3.8 Flash (استخراج سريع)</option>
                  <option value="gemini-4-hydrogen">Gemini 4 Hydrogen (ذكي جداً)</option>
                  <option value="gemini-3.5-flash">Gemini 3.5 Flash (دقة عالية)</option>
                  <option value="gemini-3.5-flash-lite">Gemini 3.5 Flash Lite (خفيف وسريع)</option>
                  <option value="gemini-3.1-flash-lite">Gemini 3.1 Flash Lite (احتياطي)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#1F242B] mb-1.5">
                  موديل الأسئلة والشرح والأمثلة
                </label>
                <select
                  value={geminiSmartModel}
                  onChange={(e) => setGeminiSmartModel(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] text-sm font-bold outline-none focus:border-[#2457A7]"
                >
                  <option value="gemini-helium">Gemini Helium (الأحدث والأسرع للأسئلة — الافتراضي)</option>
                  <option value="gemini-4-hydrogen">Gemini 4 Hydrogen (ذكي جداً)</option>
                  <option value="gemini-3.8-flash">Gemini 3.8 Flash (سريع ومتوازن)</option>
                  <option value="gemini-3.5-flash">Gemini 3.5 Flash (دقة عالية)</option>
                  <option value="gemini-3.5-flash-lite">Gemini 3.5 Flash Lite (الأوفر)</option>
                  <option value="gemini-3.1-flash-lite">Gemini 3.1 Flash Lite (احتياطي)</option>
                </select>
              </div>
            </div>
          </>
        ) : (
          <div className="p-4 rounded-2xl bg-[#146B5E]/8 border border-[#146B5E]/20 text-xs text-[#1F242B] flex items-start gap-2.5 leading-relaxed">
            <ShieldCheck className="w-4 h-4 text-[#146B5E] shrink-0 mt-0.5" />
            <span>
              الذكاء الاصطناعي مفعّل وجاهز للاستخدام تلقائياً في حسابك لاستخراج الدروس والاختبارات من
              الكتب والصور، وتُدار إعداداته مركزياً من قِبل مالك النظام.
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-[#1F242B] mb-1.5">لكنة نطق الإنجليزية</label>
            <div className="flex items-center gap-2">
              <select
                value={ttsAccent}
                onChange={(e) => setTtsAccent(e.target.value as "en-US" | "en-GB")}
                className="flex-1 px-4 py-2.5 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] text-sm font-bold outline-none"
              >
                <option value="en-US">الأمريكية (US)</option>
                <option value="en-GB">البريطانية (UK)</option>
              </select>
              <button
                type="button"
                onClick={() => speakEnglish("elephant", { accent: ttsAccent })}
                title="جرّب النطق"
                className="px-3 py-2.5 rounded-xl bg-[#2457A7]/12 text-[#2457A7] text-xs font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
              >
                <Volume2 className="w-4 h-4" />
                <span>جرّب</span>
              </button>
              <button
                type="button"
                onClick={() => speakEnglish("elephant", { accent: ttsAccent, slow: true })}
                title="جرّب النطق البطيء"
                className="px-2.5 py-2.5 rounded-xl bg-[#F2EADB] text-[#5C6370] text-xs font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
              >
                <Turtle className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex items-end">
            <label className="w-full flex items-center justify-between px-4 py-2.5 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] cursor-pointer">
              <span className="text-xs font-bold text-[#1F242B]">مطاردة القط والفأر في الأسئلة</span>
              <input
                type="checkbox"
                checked={battleEnabled}
                onChange={(e) => setBattleEnabled(e.target.checked)}
                className="w-4 h-4 accent-[#146B5E]"
              />
            </label>
          </div>

          <div className="flex items-end">
            <label className="w-full flex items-center justify-between px-4 py-2.5 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] cursor-pointer">
              <span className="text-xs font-bold text-[#1F242B]">المؤثرات الصوتية</span>
              <input
                type="checkbox"
                checked={soundEnabled}
                onChange={(e) => setSoundEnabled(e.target.checked)}
                className="w-4 h-4 accent-[#146B5E]"
              />
            </label>
          </div>
        </div>

        {savedMsg && (
          <div className="text-xs font-bold text-[#146B5E] flex items-center gap-1.5">
            <Check className="w-4 h-4" />
            <span>{savedMsg}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={saving}
          className="tactile-btn tactile-btn-teal px-5 py-3 rounded-2xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
        >
          <Save className="w-4 h-4" />
          <span>{saving ? "جاري الحفظ..." : "حفظ الإعدادات"}</span>
        </button>
      </form>

      {/* PIN (Owner only) + Backup + Logout */}
      <div className="space-y-5">
        {isOwner && labFlag && (
          <div className="tactile-card rounded-3xl p-5 sm:p-6 space-y-3 border-2 border-[#146B5E]/20" data-testid="science-lab-flag-toggle">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <h3 className="text-base font-extrabold text-[#1F242B] flex items-center gap-2">
                  <FlaskConical className="w-5 h-5 text-[#146B5E]" />
                  <span>مختبر العلوم (ميزة تجريبية)</span>
                </h3>
                <p className="text-xs font-bold text-[#5C6370]">
                  {labFlag === "off"
                    ? "ظاهر لحساب المالك وأطفاله فقط حالياً."
                    : labFlag === "env"
                      ? "مفعّل لكل أولياء الأمور والأطفال (من إعداد السيرفر SCIENCE_LAB_ALL)."
                      : "مفعّل لكل أولياء الأمور والأطفال."}
                </p>
              </div>
              {labFlag === "off" && (
                <button
                  type="button"
                  disabled={labFlagBusy}
                  onClick={() => toggleScienceLabFlag(true)}
                  className="tactile-btn tactile-btn-teal min-h-[40px] px-4 rounded-xl text-xs font-extrabold cursor-pointer disabled:opacity-50"
                >
                  فعّل للجميع
                </button>
              )}
              {labFlag === "setting" && (
                <button
                  type="button"
                  disabled={labFlagBusy}
                  onClick={() => toggleScienceLabFlag(false)}
                  className="tactile-btn tactile-btn-soft min-h-[40px] px-4 rounded-xl text-xs font-extrabold cursor-pointer disabled:opacity-50"
                >
                  أعده للمالك فقط
                </button>
              )}
            </div>
          </div>
        )}

        {isOwner && kgFlag && (
          <div className="tactile-card rounded-3xl p-5 sm:p-6 space-y-3 border-2 border-[#E6A817]/30" data-testid="kg-flag-toggle">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <h3 className="text-base font-extrabold text-[#1F242B] flex items-center gap-2">
                  <Shapes className="w-5 h-5 text-[#C44A20]" />
                  <span>رياض الأطفال لكل الأسر</span>
                </h3>
                <p className="text-xs font-bold text-[#5C6370]">
                  {kgFlag === "off"
                    ? "ظاهر لحساب المالك وأطفاله (KG1/KG2) فقط حالياً."
                    : kgFlag === "env"
                      ? "مفعّل لكل الأسر التي لديها أطفال في KG1 / KG2 (من إعداد السيرفر KG_ALL)."
                      : "مفعّل لكل الأسر التي لديها أطفال في KG1 / KG2."}
                </p>
              </div>
              {kgFlag === "off" && (
                <button
                  type="button"
                  disabled={kgFlagBusy}
                  onClick={() => toggleKgFlag(true)}
                  className="tactile-btn tactile-btn-teal min-h-[40px] px-4 rounded-xl text-xs font-extrabold cursor-pointer disabled:opacity-50"
                >
                  فعّل للجميع
                </button>
              )}
              {kgFlag === "setting" && (
                <button
                  type="button"
                  disabled={kgFlagBusy}
                  onClick={() => toggleKgFlag(false)}
                  className="tactile-btn tactile-btn-soft min-h-[40px] px-4 rounded-xl text-xs font-extrabold cursor-pointer disabled:opacity-50"
                >
                  أعده للمالك فقط
                </button>
              )}
            </div>
          </div>
        )}

        {isOwner && (
          <form onSubmit={handleChangePin} className="tactile-card rounded-3xl p-5 sm:p-6 space-y-4">
            <h3 className="text-lg font-extrabold text-[#1F242B] flex items-center gap-2">
              <KeyRound className="w-5 h-5 text-[#C44A20]" />
              <span>تغيير الرقم السري الاحتياطي للمالك</span>
            </h3>

            <input
              type="password"
              inputMode="numeric"
              pattern="\d{4,10}"
              required
              value={newPin}
              onChange={(e) => setNewPin(e.target.value.replace(/\D/g, "").slice(0, 10))}
              placeholder="رقم سري جديد (4-10 أرقام)"
              dir="ltr"
              className="w-full px-4 py-2.5 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] text-center text-lg font-bold tracking-widest outline-none"
            />

            {pinMsg && <div className="text-xs font-bold text-[#146B5E]">{pinMsg}</div>}

            <button
              type="submit"
              disabled={newPin.length < 4}
              className="tactile-btn tactile-btn-soft px-5 py-2.5 rounded-xl text-sm font-bold cursor-pointer disabled:opacity-50 inline-flex items-center gap-2"
            >
              <KeyRound className="w-4 h-4" aria-hidden="true" /> تحديث الرقم السري
            </button>
          </form>
        )}

        <div className="tactile-card rounded-3xl p-5 sm:p-6 space-y-4">
          <h3 className="text-lg font-extrabold text-[#1F242B] flex items-center gap-2"><DatabaseBackup className="w-5 h-5 text-[#146B5E]" aria-hidden="true" /> النسخ الاحتياطي وإدارة الجلسة</h3>
          <p className="text-xs text-[#5C6370]">
            يمكنك تحميل نسخة احتياطية كاملة بصيغة JSON لكل المجلدات والكلمات والاختبارات وتقدم الطفل في أي وقت.
          </p>

          <div className="flex flex-wrap items-center gap-3">
            <a
              href="/api/backup"
              className="tactile-btn tactile-btn-primary px-5 py-2.5 rounded-xl text-sm font-bold inline-flex items-center gap-2"
            >
              <Download className="w-4 h-4" />
              <span>تنزيل نسخة احتياطية (JSON)</span>
            </a>

            <button
              type="button"
              onClick={onLogout}
              className="tactile-btn tactile-btn-soft px-4 py-2.5 rounded-xl text-sm font-bold text-[#C93B3B] inline-flex items-center gap-2 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>قفل وضع ولي الأمر</span>
            </button>
            <button
              type="button"
              onClick={async () => {
                if (!confirm("سيتم تسجيل خروجك من كل الأجهزة والمتصفحات. متابعة؟")) return;
                postToServiceWorker({ type: "logout" });
                await fetch("/api/auth/parent", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ action: "logout_all" }),
                });
                onLogout();
              }}
              className="tactile-btn tactile-btn-soft px-4 py-2.5 rounded-xl text-sm font-bold text-[#C93B3B] inline-flex items-center gap-2 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>تسجيل الخروج من كل الأجهزة</span>
            </button>
          </div>
        </div>

        <div className="tactile-card rounded-3xl p-5 sm:p-6 space-y-3 border border-[#F3C6C6]">
          <h3 className="text-lg font-extrabold text-[#B3261E] flex items-center gap-2">
            <Trash2 className="w-5 h-5" aria-hidden="true" /> حذف الحساب
          </h3>
          <p className="text-xs text-[#5C6370] leading-6">
            حذف حساب ولي الأمر وملفات الأبناء وكل بيانات مذاكرتهم نهائياً، ولا يمكن التراجع عنه.
          </p>
          <a
            href="/delete-account"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#B3261E] text-white text-sm font-bold"
          >
            <Trash2 className="w-4 h-4" aria-hidden="true" /> حذف حسابي وكل البيانات
          </a>
        </div>
      </div>
    </div>
  );
}
