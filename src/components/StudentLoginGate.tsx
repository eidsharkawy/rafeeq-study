"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { BookOpen, Eye, EyeOff, KeyRound, LogIn, User } from "lucide-react";
import { useApp } from "./AppProvider";
import { LegalFooter } from "./LegalFooter";

export function StudentLoginGate() {
  const router = useRouter();
  const pathname = usePathname();
  const { authLoaded, hasConfiguredStudents, refreshState } = useApp();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startPress = () => {
    pressTimer.current = setTimeout(() => router.push("/parent"), 1200);
  };
  const cancelPress = () => {
    if (pressTimer.current) clearTimeout(pressTimer.current);
    pressTimer.current = null;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) return;
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch("/api/auth/student", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "login",
          username: username.trim(),
          password,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "اسم المستخدم أو كلمة المرور غير صحيحة");
        return;
      }
      setPassword("");
      await refreshState();
      if (pathname?.startsWith("/login")) {
        router.push("/");
      }
    } catch {
      setError("حدث خطأ في الاتصال بالخادم");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-dvh flex items-center justify-center px-4 py-10 bg-[#FAF6EE]">
      <div className="w-full max-w-md space-y-5">
        <div className="text-center space-y-2.5">
          <div
            className="w-16 h-16 rounded-3xl bg-[#C44A20] text-[#FFFDF9] flex items-center justify-center shadow-[0_5px_0_0_#8E3414] mx-auto select-none touch-none"
            onPointerDown={startPress}
            onPointerUp={cancelPress}
            onPointerLeave={cancelPress}
            onContextMenu={(e) => e.preventDefault()}
            aria-hidden="true"
          >
            <BookOpen className="w-8 h-8" />
          </div>
          <div className="text-sm font-extrabold text-[#C44A20] tracking-wide">رفيق المذاكرة</div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1F242B]">
            أهلاً بيك! ادخل وابدأ مذاكرتك
          </h1>
          <p className="text-sm text-[#5C6370] text-balance max-w-sm mx-auto">
            اكتب اسمك والرمز السري عشان تفتح ملفك ومواد مذاكرتك
          </p>
        </div>

        {authLoaded && !hasConfiguredStudents && (
          <div className="p-4 rounded-3xl bg-[#E6A817]/15 border border-[#E6A817]/40 text-xs sm:text-sm font-bold text-[#9A6B16] text-center">
            حسابك لسه مش جاهز — اطلب من ولي أمرك يجهّز لك اسمك والرمز السري.
          </div>
        )}

        <form
          onSubmit={handleSubmit}
          className="tactile-card rounded-3xl p-6 sm:p-7 space-y-4 bg-[#FFFDF9]"
        >
          {error && (
            <div className="p-3 rounded-2xl bg-[#C93B3B]/10 border border-[#C93B3B]/30 text-xs font-bold text-[#C93B3B] text-center">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-[#1F242B] mb-1.5">
              اسمك (اسم المستخدم)
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-[#5C6370] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                dir="ltr"
                autoComplete="username"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="اكتب اسمك هنا"
                className="w-full pr-10 pl-4 py-3 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] text-sm font-bold text-left outline-none placeholder:text-[#6B6358] placeholder:font-semibold focus:border-[#2457A7] focus-visible:ring-2 focus-visible:ring-[#2457A7]/30"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#1F242B] mb-1.5">
              الرمز السري (كلمة المرور)
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-[#5C6370] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type={showPassword ? "text" : "password"}
                dir="ltr"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="اكتب الرمز السري"
                className="w-full pr-10 pl-14 py-3 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] text-sm font-bold text-left outline-none placeholder:text-[#6B6358] placeholder:font-semibold focus:border-[#2457A7] focus-visible:ring-2 focus-visible:ring-[#2457A7]/30"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute left-1 top-1/2 -translate-y-1/2 w-11 h-11 rounded-xl flex items-center justify-center text-[#5C6370] hover:text-[#1F242B] cursor-pointer"
                aria-label={showPassword ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}
              >
                {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting || !username.trim() || !password}
            className="w-full tactile-btn tactile-btn-primary min-h-[48px] py-3.5 rounded-2xl text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <LogIn className="w-4 h-4 rtl:-scale-x-100" />
            <span>{submitting ? "جاري تسجيل الدخول..." : "دخول إلى حسابي"}</span>
          </button>
        </form>

        <div className="text-center">
          <Link
            href="/parent"
            className="text-xs font-semibold text-[#5C6370]/80 hover:text-[#5C6370] hover:underline underline-offset-4 inline-flex items-center min-h-[44px] px-4"
          >
            لأولياء الأمور
          </Link>
          <Link
            href="/teacher"
            className="text-xs font-semibold text-[#5C6370]/80 hover:text-[#5C6370] hover:underline underline-offset-4 inline-flex items-center min-h-[44px] px-4"
          >
            للمدرسين 🏫
          </Link>
        </div>

        <LegalFooter />
      </div>
    </div>
  );
}
