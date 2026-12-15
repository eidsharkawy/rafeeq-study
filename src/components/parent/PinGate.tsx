"use client";

import React, { useState } from "react";
import { useSearchParams } from "next/navigation";
import { AlertTriangle, ChevronDown, ChevronUp, Hourglass, KeyRound, Lock, ShieldCheck, ArrowRight, LogIn } from "lucide-react";
import { useApp } from "../AppProvider";
import { LegalFooter } from "../LegalFooter";

const AUTH_ERROR_MESSAGES: Record<string, string> = {
  account_disabled: "تم تعطيل هذا الحساب مؤقتاً. تواصل مع إدارة التطبيق.",
  google_not_configured:
    "تسجيل الدخول عبر Google غير مفعّل بعد على السيرفر (أضف GOOGLE_CLIENT_ID و GOOGLE_CLIENT_SECRET في ملف .env).",
  oauth_failed: "تعذر إتمام تسجيل الدخول عبر Google. حاول مرة أخرى.",
  pending_approval: "حسابك في انتظار الموافقة.",
};

export function PinGate({ onUnlocked }: { onUnlocked: () => void }) {
  const { settings, refreshState } = useApp();
  const searchParams = useSearchParams();
  const authErrorCode = (searchParams.get("authError") || "").trim();
  const authErrorBanner = AUTH_ERROR_MESSAGES[authErrorCode] || "";

  const [showPinSection, setShowPinSection] = useState(!settings.googleAuthConfigured);
  const [mode, setMode] = useState<"login" | "setup">(
    settings.pinConfigured ? "login" : "setup"
  );
  const [pin, setPin] = useState("");
  const [childName, setChildName] = useState(settings.childName || "بطل المذاكرة");
  const [geminiApiKey, setGeminiApiKey] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/parent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "login", pin }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "الرقم السري غير صحيح");
      await refreshState();
      onUnlocked();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ في تسجيل الدخول");
    } finally {
      setLoading(false);
    }
  };

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/parent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "setup",
          newPin: pin,
          childName,
          geminiApiKey,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "تعذر حفظ الإعداد الأولي");
      await refreshState();
      onUnlocked();
    } catch (err) {
      setError(err instanceof Error ? err.message : "حدث خطأ");
    } finally {
      setLoading(false);
    }
  };

  if (authErrorCode === "pending_approval") {
    return (
      <div className="max-w-md mx-auto my-4 space-y-4 px-4">
        <div className="tactile-card rounded-3xl p-6 sm:p-8 space-y-5 text-center">
          <div className="w-16 h-16 rounded-2xl bg-[#9A6B16] text-[#FFFDF9] flex items-center justify-center mx-auto">
            <Hourglass className="w-8 h-8" />
          </div>
          <h1 className="text-2xl font-extrabold text-[#1F242B]">حسابك في انتظار الموافقة</h1>
          <p className="text-sm text-[#5C6370] leading-loose">
            شكراً لتسجيلك في رفيق المذاكرة! 🌟 تم استلام طلبك بنجاح، وسيتم تفعيل حسابك بعد مراجعته.
            جرّب تسجيل الدخول مرة أخرى لاحقاً.
          </p>
          <a
            href="/parent"
            className="tactile-btn tactile-btn-soft inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold"
          >
            <ArrowRight className="w-4 h-4" aria-hidden="true" /> الرجوع لصفحة الدخول
          </a>
        </div>
        <LegalFooter />
      </div>
    );
  }

  return (
    <div className="max-w-md mx-auto my-4 space-y-4 px-4">
      <div className="tactile-card rounded-3xl p-6 sm:p-8 space-y-5">
      <div className="text-center space-y-2">
        <div className="w-14 h-14 rounded-2xl bg-[#1F242B] text-[#FFFDF9] flex items-center justify-center mx-auto">
          <Lock className="w-7 h-7" />
        </div>
        <h1 className="text-2xl font-extrabold text-[#1F242B]">دخول أولياء الأمور</h1>
        <p className="text-xs sm:text-sm text-[#5C6370]">
          سجّل الدخول بحساب Google لإدارة حسابات أبنائك ومجلداتك الخاصة بأمان
        </p>
      </div>

      {authErrorBanner && (
        <div className="p-3.5 rounded-2xl bg-[#C93B3B]/10 border border-[#C93B3B]/30 text-xs font-bold text-[#C93B3B] flex items-start gap-2 leading-relaxed">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{authErrorBanner}</span>
        </div>
      )}

      {/* Primary Google Sign-in */}
      <div className="space-y-2.5">
        <a
          href="/api/auth/google/start"
          className="w-full py-3.5 px-5 rounded-2xl bg-[#FFFDF9] border-2 border-[#1F242B] shadow-[0_4px_0_0_#1F242B] hover:translate-y-[1px] hover:shadow-[0_3px_0_0_#1F242B] active:translate-y-[3px] active:shadow-none transition-all font-extrabold text-sm sm:text-base text-[#1F242B] flex items-center justify-center gap-3"
        >
          <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#EA4335"
              d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.5 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.8 9.1-9.2 0-.6-.1-1.1-.2-1.6H12z"
            />
            <path
              fill="#34A853"
              d="M3.7 7.6l3.2 2.3C7.8 7.8 9.7 6.5 12 6.5c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.5 14.6 2.5 12 2.5 8.3 2.5 5.1 4.6 3.7 7.6z"
            />
            <path
              fill="#FBBC05"
              d="M12 21.5c2.5 0 4.7-.8 6.3-2.3l-2.9-2.4c-.8.6-1.9 1-3.4 1-3.9 0-5.2-2.6-5.5-3.9l-3.2 2.4c1.4 3 4.6 5.2 8.7 5.2z"
            />
            <path
              fill="#4285F4"
              d="M21.1 12.3c0-.6-.1-1.1-.2-1.6H12v3.9h5.5c-.3 1.4-1.1 2.4-2.1 3l2.9 2.4c1.8-1.7 2.8-4.2 2.8-7.7z"
            />
          </svg>
          <span>الدخول بحساب Google</span>
        </a>

        {!settings.googleAuthConfigured && (
          <p className="text-[11px] text-[#9A6B16] text-center font-semibold">
            ملاحظة: لتفعيل زر Google أضف بيانات Google OAuth في ملف `.env`.
          </p>
        )}
      </div>

      {/* Divider */}
      <div className="relative flex items-center justify-center py-1">
        <div className="border-t border-[#E4D9C8] w-full" />
        <span className="px-3 bg-[#FFFDF9] text-[11px] font-bold text-[#5C6370] shrink-0">
          أو
        </span>
        <div className="border-t border-[#E4D9C8] w-full" />
      </div>

      {/* Owner Fallback PIN Toggle */}
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => setShowPinSection((v) => !v)}
          className="w-full px-4 py-2.5 min-h-[44px] rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] text-xs font-extrabold text-[#1F242B] flex items-center justify-between cursor-pointer hover:border-[#2457A7]"
        >
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-[#146B5E]" />
            <span>الدخول برقم سري</span>
          </span>
          {showPinSection ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>

        {showPinSection && (
          <div className="space-y-4 pt-1">
            {!settings.pinConfigured && (
              <div className="flex bg-[#F2EADB] p-1 rounded-xl border border-[#E4D9C8]">
                <button
                  type="button"
                  onClick={() => {
                    setMode("setup");
                    setError("");
                  }}
                  aria-pressed={mode === "setup"}
                  className={`flex-1 py-2 min-h-[44px] rounded-lg text-xs font-bold cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                    mode === "setup" ? "bg-[#FFFDF9] text-[#1F242B] shadow-xs" : "text-[#5C6370]"
                  }`}
                >
                  <KeyRound className="w-3.5 h-3.5" aria-hidden="true" /> إعداد رقم سري جديد
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode("login");
                    setError("");
                  }}
                  aria-pressed={mode === "login"}
                  className={`flex-1 py-2 min-h-[44px] rounded-lg text-xs font-bold cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                    mode === "login" ? "bg-[#FFFDF9] text-[#1F242B] shadow-xs" : "text-[#5C6370]"
                  }`}
                >
                  <LogIn className="w-3.5 h-3.5" aria-hidden="true" /> دخول برقم سري
                </button>
              </div>
            )}

            {mode === "setup" && !settings.pinConfigured ? (
              <form onSubmit={handleSetup} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-bold text-[#1F242B] mb-1.5">اسم الطفل</label>
                  <input
                    type="text"
                    required
                    value={childName}
                    onChange={(e) => setChildName(e.target.value)}
                    className="w-full px-4 py-3 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] focus:border-[#2457A7] outline-none text-sm font-bold"
                    placeholder="مثال: آدم"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#1F242B] mb-1.5">
                    الرقم السري (4 إلى 10 أرقام)
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    pattern="\d{4,10}"
                    required
                    value={pin}
                    onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 10))}
                    className="w-full px-4 py-3 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] focus:border-[#2457A7] outline-none text-center text-xl tracking-[0.4em] font-bold"
                    placeholder="••••"
                    dir="ltr"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#1F242B] mb-1.5">
                    مفتاح Google Gemini API (اختياري الآن)
                  </label>
                  <input
                    type="password"
                    value={geminiApiKey}
                    onChange={(e) => setGeminiApiKey(e.target.value)}
                    className="w-full px-4 py-3 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] focus:border-[#2457A7] outline-none text-sm font-mono"
                    placeholder="AIza..."
                    dir="ltr"
                  />
                </div>

                {error && <div className="text-xs font-bold text-[#C93B3B] text-center">{error}</div>}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full tactile-btn tactile-btn-primary py-3 rounded-2xl font-bold text-sm cursor-pointer disabled:opacity-50"
                >
                  {loading ? "جاري الحفظ..." : "حفظ والدخول للوحة التحكم"}
                </button>
              </form>
            ) : (
              <form onSubmit={handleLogin} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-bold text-[#1F242B] mb-1.5">
                    الرقم السري
                  </label>
                  <div className="relative">
                    <input
                      type="password"
                      inputMode="numeric"
                      required
                      value={pin}
                      onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 10))}
                      className="w-full px-4 py-3 rounded-xl bg-[#FAF6EE] border border-[#E4D9C8] focus:border-[#2457A7] outline-none text-center text-xl tracking-[0.4em] font-bold"
                      placeholder="••••"
                      dir="ltr"
                    />
                    <KeyRound className="w-4 h-4 text-[#5C6370] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  </div>
                </div>

                {error && <div className="text-xs font-bold text-[#C93B3B] text-center">{error}</div>}

                <button
                  type="submit"
                  disabled={loading || pin.length < 4}
                  className="w-full tactile-btn tactile-btn-primary py-3 rounded-2xl font-bold text-sm cursor-pointer disabled:opacity-50"
                >
                  {loading ? "جاري التحقق..." : "دخول"}
                </button>
              </form>
            )}
          </div>
        )}
      </div>
      </div>
      <div className="text-center">
        <a href="/teacher" className="text-xs font-semibold text-[#5C6370]/80 hover:text-[#5C6370] hover:underline underline-offset-4 inline-flex items-center min-h-[44px] px-4">
          للمدرسين 🏫
        </a>
      </div>
      <LegalFooter />
    </div>
  );
}
