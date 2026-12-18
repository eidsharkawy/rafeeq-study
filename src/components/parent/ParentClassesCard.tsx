"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Award, BellRing, School } from "lucide-react";
import { ChildAvatarBadge } from "../ChildAvatarBadge";

/**
 * «فصول الأولاد» in the parent dashboard: a new-join alert («ابنك انضم لفصل
 * كذا مع المدرس كذا») with withdraw, plus every child's class memberships
 * with withdraw / unblock. Hidden entirely while the feature flag is off or
 * no child has any membership.
 */

interface Membership {
  child_id: string;
  child_name: string;
  child_avatar: string;
  class_id: string;
  class_name: string;
  school_name?: string | null;
  subject: string;
  teacher_name: string;
  status: "pending" | "approved" | "rejected" | "removed";
  parent_blocked: boolean;
  is_new_alert: boolean;
  certificates?: Array<{ id: string; title: string; reason: string; teacher_name: string; issued_at: string }>;
}

const STATUS_LABEL: Record<Membership["status"], string> = {
  pending: "طلب انضمام مستني موافقة المدرس",
  approved: "عضو في الفصل",
  rejected: "المدرس رفض الطلب",
  removed: "مش عضو دلوقتي",
};

export function ParentClassesCard() {
  const [memberships, setMemberships] = useState<Membership[] | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const fetchMemberships = useCallback(async (): Promise<Membership[]> => {
    try {
      const res = await fetch("/api/parent/classes", { cache: "no-store" });
      if (!res.ok) return [];
      const json = await res.json();
      return Array.isArray(json.memberships) ? json.memberships : [];
    } catch {
      return [];
    }
  }, []);

  const load = useCallback(async () => {
    setMemberships(await fetchMemberships());
  }, [fetchMemberships]);

  useEffect(() => {
    let alive = true;
    fetchMemberships().then((list) => {
      if (alive) setMemberships(list);
    });
    return () => {
      alive = false;
    };
  }, [fetchMemberships]);

  const act = async (m: Membership, action: "withdraw" | "unblock" | "seen") => {
    setBusy(`${m.class_id}:${m.child_id}:${action}`);
    setError("");
    try {
      const res = await fetch("/api/parent/classes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, class_id: m.class_id, child_id: m.child_id }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "حصلت مشكلة");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ");
    } finally {
      setBusy("");
    }
  };

  if (!memberships || memberships.length === 0) return null;
  const alerts = memberships.filter((m) => m.is_new_alert);

  return (
    <div className="space-y-4">
      {alerts.map((m) => (
        <div
          key={`alert-${m.class_id}-${m.child_id}`}
          className="p-4 rounded-3xl bg-[#2457A7]/10 border border-[#2457A7]/35 space-y-3"
          role="alert"
        >
          <p className="text-sm font-extrabold text-[#1F242B] flex items-start gap-2">
            <BellRing className="w-5 h-5 text-[#2457A7] shrink-0" aria-hidden="true" />
            <span>
              {m.child_avatar} {m.child_name} انضم لفصل «{m.class_name}» ({m.subject}) مع المدرس {m.teacher_name}.
              المدرس هيشوف اسمه الأول ونتائج كويزات الفصل بس، وتقدر تنسحب بيه في أي وقت.
            </span>
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy !== ""}
              onClick={() => act(m, "seen")}
              className="px-4 py-2.5 rounded-xl text-xs font-extrabold cursor-pointer min-h-[44px] bg-[#146B5E] text-[#FFFDF9] disabled:opacity-50"
            >
              تمام، عرفت
            </button>
            <button
              type="button"
              disabled={busy !== ""}
              onClick={() => act(m, "withdraw")}
              className="px-4 py-2.5 rounded-xl text-xs font-extrabold cursor-pointer min-h-[44px] bg-[#C93B3B]/10 text-[#C93B3B] disabled:opacity-50"
            >
              انسحاب من الفصل
            </button>
          </div>
        </div>
      ))}

      <section className="tactile-card rounded-3xl p-5 space-y-3">
        <h3 className="text-base font-extrabold text-[#1F242B] flex items-center gap-2">
          <School className="w-5 h-5 text-[#146B5E]" aria-hidden="true" /> فصول الأولاد
        </h3>
        {error && <p className="text-xs font-bold text-[#C93B3B]">{error}</p>}
        <div className="space-y-2.5">
          {memberships.map((m) => (
            <div
              key={`${m.class_id}-${m.child_id}`}
              className="rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] p-3.5 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <ChildAvatarBadge avatar={m.child_avatar} size="md" />
                <div className="min-w-0">
                  <div className="font-extrabold text-sm text-[#1F242B] truncate">
                    {m.child_name} — فصل «{m.class_name}»
                  </div>
                  <div className="text-xs font-bold text-[#5C6370]">
                    {m.subject} • مع {m.teacher_name}{m.school_name ? ` • 🏫 ${m.school_name}` : ""} • {STATUS_LABEL[m.status]}
                    {m.parent_blocked ? " • الانضمام موقوف منك" : ""}
                  </div>
                </div>
              </div>
              <div className="flex gap-2">
                {(m.status === "approved" || m.status === "pending") && (
                  <button
                    type="button"
                    disabled={busy !== ""}
                    onClick={() => act(m, "withdraw")}
                    className="px-3.5 py-2 rounded-xl text-xs font-extrabold cursor-pointer min-h-[44px] bg-[#C93B3B]/10 text-[#C93B3B] disabled:opacity-50"
                  >
                    انسحاب
                  </button>
                )}
                {m.parent_blocked && (
                  <button
                    type="button"
                    disabled={busy !== ""}
                    onClick={() => act(m, "unblock")}
                    className="px-3.5 py-2 rounded-xl text-xs font-extrabold cursor-pointer min-h-[44px] bg-[#146B5E] text-[#FFFDF9] disabled:opacity-50"
                  >
                    فك الحظر
                  </button>
                )}
              </div>
              </div>
              {(m.certificates || []).length > 0 && (
                <div className="space-y-1.5">
                  {m.certificates!.map((cert) => (
                    <div key={cert.id} className="flex items-start gap-2 rounded-xl bg-[#FFFDF9] border border-[#E6A817]/50 px-3 py-2 min-w-0">
                      <Award className="w-4 h-4 text-[#E6A817] shrink-0 mt-0.5" aria-hidden="true" />
                      <div className="text-xs font-bold text-[#5C6370] break-words">
                        <span className="font-extrabold text-[#1F242B]">🎓 {cert.title}</span> — {cert.reason}
                        {" • مع "}{cert.teacher_name}
                        {" • "}{new Date(cert.issued_at).toLocaleDateString("ar-EG", { day: "numeric", month: "short", year: "numeric" })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
        <p className="text-[11px] font-bold text-[#5C6370]">
          الانسحاب بيوقف العضوية فوراً وبيمنع إعادة الانضمام لنفس الفصل لحد ما تفك الحظر بنفسك من هنا.
        </p>
      </section>
    </div>
  );
}
