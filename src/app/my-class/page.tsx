"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Award, ChevronLeft, ClipboardList, Hourglass, LogOut, Printer, School, Trophy } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { NewBadge } from "@/components/NewBadge";
import { ChildAvatarBadge } from "@/components/ChildAvatarBadge";

/**
 * «فصلي 🏫»: the student joins their teacher's class with a code, sees the
 * request state, class quizzes, the class honor board (top 3 + own rank),
 * and can withdraw. Student session only.
 */

interface Membership {
  class_id: string;
  class_name: string;
  subject: string;
  grade_level: string;
  teacher_name: string;
  status: "pending" | "approved";
  requested_at: string;
  honor: {
    top: Array<{ rank: number; first_name: string; avatar: string; class_points: number }>;
    my_rank: number | null;
    my_points: number;
  } | null;
  school_name: string | null;
  school_honor: {
    school_name: string;
    top: Array<{ rank: number; first_name: string; avatar: string; class_name: string; class_points: number }>;
    my_rank: number | null;
    my_points: number;
  } | null;
  competitions: Array<{
    id: string;
    title: string;
    starts_at: string;
    ends_at: string;
    status: "upcoming" | "running" | "ended";
    top: Array<{ rank: number | null; first_name: string; avatar: string; best_score: number | null; total: number | null; best_pct: number | null }>;
    my_rank: number | null;
    my_best_pct: number | null;
    my_done: boolean;
  }>;
  certificates: Array<{
    id: string;
    title: string;
    reason: string;
    class_name: string;
    subject: string;
    teacher_name: string;
    issued_at: string;
  }>;
}

const COMP_LABEL = { upcoming: "قادمة 🗓️", running: "شغالة دلوقتي 🔥", ended: "انتهت 🏁" } as const;
const fmtDT = (iso: string) =>
  new Date(iso).toLocaleString("ar-EG", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

function MyClassContent() {
  const [memberships, setMemberships] = useState<Membership[] | null>(null);
  const [gate, setGate] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [printingCert, setPrintingCert] = useState("");

  type ClassOutcome =
    | { ok: true; memberships: Membership[] }
    | { ok: false; gate: string };

  const fetchClass = useCallback(async (): Promise<ClassOutcome> => {
    try {
      const res = await fetch("/api/my-class", { cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return { ok: false, gate: String(json.error || "تعذر التحميل") };
      return { ok: true, memberships: (Array.isArray(json.memberships) ? json.memberships : []) as Membership[] };
    } catch {
      return { ok: false, gate: "تعذر الاتصال بالسيرفر" };
    }
  }, []);

  const applyClass = useCallback((outcome: ClassOutcome) => {
    if (!outcome.ok) {
      setGate(outcome.gate);
      setMemberships([]);
      return;
    }
    setGate("");
    setMemberships(outcome.memberships);
  }, []);

  const load = useCallback(async () => {
    applyClass(await fetchClass());
  }, [fetchClass, applyClass]);

  useEffect(() => {
    let cancelled = false;
    fetchClass().then((outcome) => {
      if (!cancelled) applyClass(outcome);
    });
    return () => {
      cancelled = true;
    };
  }, [fetchClass, applyClass]);

  const post = async (body: Record<string, unknown>, okMsg: string) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await fetch("/api/my-class", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "حصلت مشكلة، حاول تاني");
      setNotice(okMsg);
      setCode("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-5 pb-6">
      <section className="tactile-card rounded-3xl p-5 sm:p-7 space-y-2">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#146B5E]/10 text-[#146B5E] text-xs font-extrabold">
          <School className="w-3.5 h-3.5" /> فصل مدرستي
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1F242B] flex flex-wrap items-center gap-2">
          فصلي <NewBadge featureId="my-class" />
        </h1>
        <p className="text-sm font-bold text-[#5C6370]">
          ادخل كود الفصل اللي المدرس اداهولك، وهو هيوافق على طلبك. بعدها كويزات الفصل هتوصلك هنا وفي صفحة الاختبارات.
        </p>
      </section>

      {gate ? (
        <section className="tactile-card rounded-3xl p-6 text-center space-y-3">
          <p className="text-sm font-extrabold text-[#5C6370]">{gate}</p>
          <Link href="/login" className="tactile-btn tactile-btn-primary px-5 py-3 rounded-2xl text-sm font-extrabold inline-flex min-h-[48px] items-center">
            دخول الطالب
          </Link>
        </section>
      ) : memberships === null ? (
        <div className="h-48 rounded-3xl bg-[#F2EADB] animate-pulse" />
      ) : (
        <>
          {error && (
            <div className="p-3.5 rounded-2xl bg-[#C93B3B]/10 border border-[#C93B3B]/30 text-sm font-bold text-[#C93B3B]">{error}</div>
          )}
          {notice && (
            <div className="p-3.5 rounded-2xl bg-[#146B5E]/10 border border-[#146B5E]/30 text-sm font-bold text-[#146B5E]">{notice}</div>
          )}

          <section className="tactile-card rounded-3xl p-5 sm:p-7 space-y-3">
            <h2 className="text-lg font-extrabold text-[#1F242B]">انضم لفصل بكود</h2>
            <div className="flex flex-wrap gap-2">
              <input
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6))}
                placeholder="ABC123"
                aria-label="كود انضمام الفصل"
                dir="ltr"
                className="flex-1 min-w-[180px] px-4 py-3 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] text-lg font-extrabold tracking-[0.2em] text-center text-[#1F242B] outline-none focus:border-[#2457A7]"
              />
              <button
                type="button"
                disabled={busy || code.length !== 6}
                onClick={() => post({ action: "join", code }, "وصل طلبك للمدرس 🎉 استنى موافقته")}
                className="tactile-btn tactile-btn-primary px-5 py-3 rounded-2xl text-sm font-extrabold cursor-pointer disabled:opacity-50 min-h-[48px]"
              >
                ابعت طلب الانضمام
              </button>
            </div>
          </section>

          {memberships.length === 0 ? (
            <p className="text-sm font-bold text-[#5C6370] text-center">لسه مش عضو في أي فصل. اطلب الكود من مدرسك وادخله فوق 👆</p>
          ) : (
            memberships.map((m) => (
              <section key={m.class_id} className="tactile-card rounded-3xl p-5 sm:p-7 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-extrabold text-[#1F242B]">{m.class_name}</h2>
                    <p className="text-sm font-bold text-[#5C6370]">
                      {m.subject} • {m.grade_level} • مع {m.teacher_name}
                      {m.school_name ? ` • ${m.school_name}` : ""}
                    </p>
                  </div>
                  {m.status === "approved" ? (
                    <span className="px-2.5 py-1 rounded-full bg-[#146B5E]/12 text-[#146B5E] text-xs font-extrabold">عضو في الفصل 🎉</span>
                  ) : (
                    <span className="px-2.5 py-1 rounded-full bg-[#9A6B16]/15 text-[#9A6B16] text-xs font-extrabold inline-flex items-center gap-1">
                      <Hourglass className="w-3.5 h-3.5" /> طلبك مستني موافقة المدرس
                    </span>
                  )}
                </div>

                {m.status === "approved" && (
                  <>
                    <Link
                      href="/quizzes"
                      className="flex items-center justify-between gap-3 rounded-2xl bg-[#7A4FB5]/10 border border-[#7A4FB5]/25 p-4"
                    >
                      <span className="font-extrabold text-[#1F242B] inline-flex items-center gap-2">
                        <ClipboardList className="w-5 h-5 text-[#7A4FB5]" /> كويزات الفصل في صفحة الاختبارات
                      </span>
                      <ChevronLeft className="w-5 h-5 text-[#7A4FB5]" aria-hidden="true" />
                    </Link>

                    {(m.competitions || []).length > 0 && (
                      <div className="space-y-2.5">
                        <h3 className="font-extrabold text-[#1F242B] flex items-center gap-2">
                          <Trophy className="w-5 h-5 text-[#E6A817]" /> مسابقات الفصل
                        </h3>
                        {m.competitions.map((c) => (
                          <div key={c.id} className="rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] p-4 space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="min-w-0">
                                <div className="font-extrabold text-[#1F242B] break-words">{c.title}</div>
                                <div className="text-xs font-bold text-[#5C6370]">{fmtDT(c.starts_at)} ← {fmtDT(c.ends_at)}</div>
                              </div>
                              <span className={`px-2.5 py-1 rounded-full text-xs font-extrabold shrink-0 ${c.status === "running" ? "bg-[#146B5E]/12 text-[#146B5E]" : c.status === "upcoming" ? "bg-[#2457A7]/12 text-[#2457A7]" : "bg-[#5C6370]/15 text-[#5C6370]"}`}>
                                {COMP_LABEL[c.status]}
                              </span>
                            </div>
                            {c.top.length > 0 ? (
                              <ol className="space-y-1.5">
                                {c.top.map((e) => (
                                  <li key={e.rank} className="flex items-center gap-3 rounded-xl bg-[#FFFDF9] border border-[#E4D9C8] px-3.5 py-2">
                                    <span className="font-extrabold w-8 text-center shrink-0">{e.rank === 1 ? "🥇" : e.rank === 2 ? "🥈" : "🥉"}</span>
                                    <ChildAvatarBadge avatar={e.avatar} size="md" />
                                    <span className="font-extrabold text-[#1F242B] truncate">{e.first_name}</span>
                                    <span className="ms-auto text-xs font-extrabold text-[#146B5E] shrink-0">{e.best_score}/{e.total} ({e.best_pct}%)</span>
                                  </li>
                                ))}
                              </ol>
                            ) : (
                              <p className="text-xs font-bold text-[#5C6370]">
                                {c.status === "upcoming" ? "استعد! المسابقة هتفتح في معادها في صفحة الاختبارات." : "لسه محدش سلّم. كن أول واحد!"}
                              </p>
                            )}
                            <p className="text-sm font-extrabold text-[#2457A7]">
                              {c.my_done
                                ? `ترتيبك: ${c.my_rank ?? "—"} • أفضل درجة ليك: ${c.my_best_pct}%`
                                : c.status === "running"
                                  ? "لسه ما دخلتش المسابقة — حلّها من صفحة الاختبارات 💪"
                                  : "ما شاركتش في المسابقة دي"}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}

                    {(m.certificates || []).length > 0 && (
                      <div className="space-y-2.5">
                        <h3 className="font-extrabold text-[#1F242B] flex items-center gap-2">
                          <Award className="w-5 h-5 text-[#7A4FB5]" /> شهاداتي
                        </h3>
                        <style>{`@media print { body * { visibility: hidden !important; } .cert-print-area, .cert-print-area * { visibility: visible !important; } .cert-print-area { position: absolute !important; inset: 0 auto auto 0 !important; width: 100% !important; } }`}</style>
                        <div className="grid gap-3 sm:grid-cols-2">
                          {m.certificates.map((cert) => (
                            <div key={cert.id} className="space-y-2 min-w-0">
                              <div className={`rounded-3xl bg-[#FFFDF9] border-2 border-[#E6A817]/70 p-5 text-center space-y-2 shadow-sm ${printingCert === cert.id ? "cert-print-area" : ""}`}>
                                <div className="text-4xl" aria-hidden="true">🎓</div>
                                <div className="text-[11px] font-extrabold tracking-wide text-[#9A6B16]">شهادة تقدير</div>
                                <div className="text-lg font-extrabold text-[#1F242B] break-words">{cert.title}</div>
                                <p className="text-sm font-bold text-[#5C6370] break-words">{cert.reason}</p>
                                <div className="border-t border-dashed border-[#E4D9C8] pt-2 text-xs font-bold text-[#5C6370] break-words">
                                  فصل «{cert.class_name}» • {cert.subject} • مع {cert.teacher_name}
                                  <br />
                                  {new Date(cert.issued_at).toLocaleDateString("ar-EG", { day: "numeric", month: "long", year: "numeric" })}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => { setPrintingCert(cert.id); setTimeout(() => window.print(), 50); }}
                                className="tactile-btn tactile-btn-soft px-3.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer min-h-[44px]"
                              >
                                <Printer className="w-3.5 h-3.5" /> طباعة الشهادة
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {m.honor && (
                      <div className="space-y-2">
                        <h3 className="font-extrabold text-[#1F242B] flex items-center gap-2">
                          <Award className="w-5 h-5 text-[#E6A817]" /> لوحة شرف الفصل
                        </h3>
                        <ol className="space-y-2">
                          {m.honor.top.map((h) => (
                            <li key={h.rank} className="flex items-center gap-3 rounded-2xl bg-[#FAF6EE] border border-[#E4D9C8] px-4 py-2.5">
                              <span className="font-extrabold w-8 text-center">
                                {h.rank === 1 ? "🥇" : h.rank === 2 ? "🥈" : "🥉"}
                              </span>
                              <ChildAvatarBadge avatar={h.avatar} size="md" />
                              <span className="font-extrabold text-[#1F242B]">{h.first_name}</span>
                              <span className="ms-auto text-sm font-extrabold text-[#5C6370]">⭐ {h.class_points}</span>
                            </li>
                          ))}
                        </ol>
                        <p className="text-sm font-extrabold text-[#2457A7]">
                          ترتيبك: {m.honor.my_rank ?? "—"} • نقاط الفصل بتاعتك: ⭐ {m.honor.my_points}
                        </p>
                      </div>
                    )}

                    {m.school_honor && (
                      <div className="space-y-2">
                        <h3 className="font-extrabold text-[#1F242B] flex items-center gap-2">
                          <Trophy className="w-5 h-5 text-[#146B5E]" /> لوحة شرف المدرسة «{m.school_honor.school_name}»
                        </h3>
                        <ol className="space-y-2">
                          {m.school_honor.top.map((h) => (
                            <li key={h.rank} className="flex items-center gap-3 rounded-2xl bg-[#146B5E]/8 border border-[#146B5E]/25 px-4 py-2.5 min-w-0">
                              <span className="font-extrabold w-8 text-center shrink-0">
                                {h.rank === 1 ? "🥇" : h.rank === 2 ? "🥈" : "🥉"}
                              </span>
                              <ChildAvatarBadge avatar={h.avatar} size="md" />
                              <span className="font-extrabold text-[#1F242B] truncate">{h.first_name}</span>
                              <span className="text-xs font-bold text-[#5C6370] truncate">{h.class_name}</span>
                              <span className="ms-auto text-sm font-extrabold text-[#5C6370] shrink-0">⭐ {h.class_points}</span>
                            </li>
                          ))}
                        </ol>
                        <p className="text-sm font-extrabold text-[#146B5E]">
                          ترتيبك في المدرسة: {m.school_honor.my_rank ?? "—"} • نقاطك: ⭐ {m.school_honor.my_points}
                        </p>
                      </div>
                    )}
                  </>
                )}

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => post({ action: "withdraw", class_id: m.class_id }, "انسحبت من الفصل")}
                  className="px-4 py-2.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer min-h-[44px] bg-[#C93B3B]/10 text-[#C93B3B] disabled:opacity-50"
                >
                  <LogOut className="w-3.5 h-3.5" /> {m.status === "pending" ? "إلغاء الطلب" : "انسحاب من الفصل"}
                </button>
              </section>
            ))
          )}
        </>
      )}
    </div>
  );
}

export default function MyClassPage() {
  return (
    <AppShell>
      <MyClassContent />
    </AppShell>
  );
}
