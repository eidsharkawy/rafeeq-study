"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Trash2 } from "lucide-react";
import { LegalFooter } from "@/components/LegalFooter";
import { PublicShell } from "@/components/PublicShell";

const CONFIRM_TEXT = "حذف حسابي";

/**
 * Public account-deletion page (the web URL Google Play asks for).
 * The parent signs in, types the confirmation, and the account, child
 * profiles and study data are deleted immediately and permanently.
 */
export default function DeleteAccountPage() {
  const [state, setState] = useState<"loading" | "guest" | "parent" | "done">("loading");
  const [email, setEmail] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/auth/parent", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        if (j?.authenticated && j?.parent) {
          setEmail(String(j.parent.email || ""));
          setState("parent");
        } else {
          setState("guest");
        }
      })
      .catch(() => setState("guest"));
  }, []);

  async function onDelete() {
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/auth/delete-account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: confirm.trim() }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        setError(String(j?.error || "تعذر حذف الحساب، حاول مرة أخرى"));
        return;
      }
      setState("done");
    } catch {
      setError("تعذر الاتصال بالخادم، حاول مرة أخرى");
    } finally {
      setBusy(false);
    }
  }

  return (
    <PublicShell maxWidth="reading" backHref="/login" backLabel="دخول الطالب">
      <div className="w-full space-y-5">
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1F242B] leading-snug">
          حذف حساب رفيق المذاكرة
        </h1>

        <article className="tactile-card rounded-3xl p-5 sm:p-8 bg-[#FFFDF9] space-y-4 text-sm leading-7 text-[#1F242B]">
          <p>
            حذف الحساب يمسح نهائياً حساب ولي الأمر وملفات الأبناء المرتبطة به وكل بيانات
            المذاكرة الخاصة بهم (التقدم، الكلمات، البطاقات، الصور والملفات المرفوعة). لا
            يمكن التراجع عن الحذف بعد تنفيذه.
          </p>

          {state === "loading" && <p className="font-bold text-[#5C6370]">جاري التحقق من تسجيل الدخول…</p>}

          {state === "guest" && (
            <div className="space-y-3">
              <p>سجّل دخول ولي الأمر أولاً، وبعدها ارجع لهذه الصفحة لإتمام الحذف.</p>
              <Link
                href="/parent"
                className="tactile-btn tactile-btn-primary inline-flex items-center min-h-[44px] px-5 py-2.5 rounded-2xl text-sm font-extrabold"
              >
                تسجيل دخول ولي الأمر
              </Link>
              <p className="text-[#5C6370]">
                لو مش قادر تسجّل دخول، اطلب الحذف بالبريد:{" "}
                <span className="font-bold">التواصل من داخل التطبيق</span>
              </p>
            </div>
          )}

          {state === "parent" && (
            <div className="space-y-3">
              <p>
                الحساب الحالي:{" "}
                <span className="font-bold" dir="ltr">
                  {email}
                </span>
              </p>
              <label className="block space-y-1.5">
                <span className="font-bold">اكتب «{CONFIRM_TEXT}» للتأكيد:</span>
                <input
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  className="w-full rounded-xl border border-[#E4D9C8] bg-[#FAF6EE] px-3 py-2.5 text-sm font-bold outline-none focus:border-[#146B5E]"
                  autoComplete="off"
                />
              </label>
              {error && <p className="font-bold text-[#B3261E]">{error}</p>}
              <button
                type="button"
                disabled={busy || confirm.trim() !== CONFIRM_TEXT}
                onClick={onDelete}
                className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl bg-[#B3261E] text-white text-sm font-bold disabled:opacity-45 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" aria-hidden="true" />
                حذف الحساب وكل البيانات نهائياً
              </button>
            </div>
          )}

          {state === "done" && (
            <p className="font-bold text-[#146B5E]">
              تم حذف حسابك وبيانات أبنائك نهائياً. شكراً لاستخدامك رفيق المذاكرة.
            </p>
          )}
        </article>

        <LegalFooter />
      </div>
    </PublicShell>
  );
}
