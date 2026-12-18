"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { BookOpenCheck, Check, Library } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useApp } from "@/components/AppProvider";
import { RafiqState } from "@/components/RafiqState";
import { normalizeTerm, TERM_BADGES } from "@/lib/term-core";

interface BookChoice {
  id: string;
  kind: "subject" | "pdf";
  name: string;
  subjectType: string;
  selected: boolean;
  detailCount: number;
  coverUrl: string | null;
  term?: string;
}

interface BookGroup {
  subjectType: string;
  label: string;
  books: BookChoice[];
}

/**
 * «اختيار كتبي»: checkboxes grouped by subject. Checking a book shows it in
 * موادي والمكتبة والبحث ومهام اليوم والخطط; unchecking hides it for this
 * student only, instantly, without touching progress.
 */
export default function MyBooksPage() {
  const { activeChild } = useApp();
  const [groups, setGroups] = useState<BookGroup[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");

  const activeChildId = activeChild?.id;
  const fetchGroups = useCallback(() => {
    const q = activeChildId ? `?childId=${encodeURIComponent(activeChildId)}` : "";
    return fetch(`/api/my-books${q}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j) => (j.groups || []) as BookGroup[]);
  }, [activeChildId]);

  const load = useCallback(() => {
    setFailed(false);
    fetchGroups()
      .then((groups) => setGroups(groups))
      .catch(() => setFailed(true));
  }, [fetchGroups]);

  const [prevChildKey, setPrevChildKey] = useState(activeChildId ?? "");
  if (prevChildKey !== (activeChildId ?? "")) {
    setPrevChildKey(activeChildId ?? "");
    setFailed(false);
  }

  useEffect(() => {
    let cancelled = false;
    fetchGroups()
      .then((groups) => {
        if (!cancelled) setGroups(groups);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [fetchGroups]);

  const toggle = async (book: BookChoice) => {
    if (busyId) return;
    const next = !book.selected;
    setBusyId(book.id);
    setNotice("");
    // Optimistic: the checkbox flips now, the save is instant per student.
    setGroups((prev) =>
      (prev || []).map((g) => ({
        ...g,
        books: g.books.map((b) => (b.id === book.id && b.kind === book.kind ? { ...b, selected: next } : b)),
      }))
    );
    try {
      const q = activeChild?.id ? `?childId=${encodeURIComponent(activeChild.id)}` : "";
      const res = await fetch(`/api/my-books${q}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: book.kind, id: book.id, selected: next }),
      });
      if (!res.ok) throw new Error();
      setNotice(
        next
          ? `«${book.name}» بقى ظاهر عندك بتقدمه زي ما هو ✅`
          : `«${book.name}» اتخفى من عندك بس، وتقدمك محفوظ لو رجعته`
      );
    } catch {
      setGroups((prev) =>
        (prev || []).map((g) => ({
          ...g,
          books: g.books.map((b) =>
            b.id === book.id && b.kind === book.kind ? { ...b, selected: book.selected } : b
          ),
        }))
      );
      setNotice("معرفناش نحفظ الاختيار، جرّب تاني");
    } finally {
      setBusyId(null);
    }
  };

  const total = (groups || []).reduce((n, g) => n + g.books.length, 0);
  const chosen = (groups || []).reduce((n, g) => n + g.books.filter((b) => b.selected).length, 0);

  return (
    <AppShell>
      <section className="tactile-card rounded-3xl p-4 sm:p-8 mb-4 sm:mb-6">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#146B5E]/10 text-[#146B5E] text-xs font-bold mb-2">
          <BookOpenCheck className="w-3.5 h-3.5" />
          <span>اختيار كتبي</span>
        </div>
        <h1 className="text-xl sm:text-3xl font-extrabold text-[#1F242B]">
          كتب {activeChild?.name || "البطل"} اللي تظهر عنده
        </h1>
        <p className="text-[13px] sm:text-sm text-[#5C6370] leading-relaxed mt-1.5">
          علّم على الكتب اللي بتذاكر منها، وشيل العلامة من اللي مش عايزه. الاختيار بيتحفظ فورًا
          ليك إنت بس، وبيتطبق على موادي والمكتبة والبحث ومهام اليوم وخطط المذاكرة. الكتاب اللي
          تشيله تقدمك فيه محفوظ، ولو علّمت عليه تاني هيرجع زي ما كان.
        </p>
        {groups !== null && total > 0 && (
          <p className="text-xs sm:text-sm font-extrabold text-[#146B5E] mt-3" data-testid="my-books-count">
            ظاهر عندك {chosen} من {total} كتاب
          </p>
        )}
        {notice && (
          <p className="text-xs sm:text-sm font-bold text-[#1F242B] bg-[#F2EADB] rounded-2xl px-3.5 py-2.5 mt-3" role="status">
            {notice}
          </p>
        )}
      </section>

      {failed ? (
        <RafiqState
          kind="error"
          title="معرفناش نجيب كتبك"
          body="اتأكد من النت وجرّب تاني."
          action={{ label: "جرّب تاني", onClick: load }}
        />
      ) : groups === null ? (
        <div className="space-y-3" aria-busy="true">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-28 rounded-3xl bg-[#F2EADB]/70 animate-pulse" />
          ))}
        </div>
      ) : total === 0 ? (
        <RafiqState
          kind="empty"
          title="لسه مفيش كتب في صفك"
          body="لما ولي الأمر يرفع كتب لصفك هتلاقيها هنا وتختار اللي يظهر عندك."
          action={{ label: "روح للمكتبة", href: "/library" }}
        />
      ) : (
        <div className="space-y-4 sm:space-y-5">
          {groups.map((group) => (
            <section key={group.subjectType} className="tactile-card rounded-3xl p-4 sm:p-6">
              <h2 className="text-base sm:text-lg font-extrabold text-[#1F242B] flex items-center gap-2 mb-3">
                <Library className="w-5 h-5 text-[#146B5E]" aria-hidden="true" />
                {group.label}
                {group.books.length > 1 && (
                  <span className="text-[11px] font-bold text-[#5C6370]">
                    ({group.books.length} كتب — اختار اللي بتذاكر منه)
                  </span>
                )}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {group.books.map((book) => (
                  <label
                    key={`${book.kind}-${book.id}`}
                    className={`flex items-center gap-3 rounded-2xl border-2 p-3.5 min-h-[72px] cursor-pointer transition-colors ${
                      book.selected
                        ? "border-[#146B5E]/50 bg-[#146B5E]/5"
                        : "border-[#E4D9C8] bg-[#FAF6EE] opacity-75"
                    } ${busyId === book.id ? "opacity-60" : ""}`}
                  >
                    <input
                      type="checkbox"
                      checked={book.selected}
                      disabled={busyId !== null}
                      onChange={() => toggle(book)}
                      data-testid={`book-choice-${book.id}`}
                      className="w-6 h-6 shrink-0 accent-[#146B5E] cursor-pointer"
                    />
                    {book.coverUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={book.coverUrl}
                        alt=""
                        className="w-11 h-14 object-cover rounded-lg border border-[#E4D9C8] shrink-0"
                        loading="lazy"
                        onError={(e) => { e.currentTarget.style.display = "none"; }}
                      />
                    ) : null}
                    <span className="min-w-0 flex-1">
                      <span className="block font-extrabold text-sm sm:text-base text-[#1F242B] leading-snug [overflow-wrap:anywhere]">
                        {book.name}
                      </span>
                      <span className="block text-[11px] font-bold text-[#5C6370] mt-0.5">
                        {book.kind === "pdf"
                          ? `كتاب PDF${book.detailCount > 0 ? ` — ${book.detailCount} صفحة` : ""}`
                          : book.detailCount > 0
                            ? `${book.detailCount} ${book.detailCount === 1 ? "درس" : "دروس"}`
                            : "كتاب المادة"}
                        {" · "}
                        {TERM_BADGES[normalizeTerm(book.term)]}
                        {" · "}
                        {book.selected ? "ظاهر عندك" : "مخفي من عندك"}
                      </span>
                    </span>
                    {book.selected && <Check className="w-5 h-5 text-[#146B5E] shrink-0" aria-hidden="true" />}
                  </label>
                ))}
              </div>
            </section>
          ))}
          <p className="text-center text-xs font-bold text-[#5C6370] pb-2">
            خلصت؟{" "}
            <Link href="/?tab=subjects" className="inline-flex items-center min-h-[36px] px-2 text-[#2457A7] hover:underline">
              ارجع لموادي
            </Link>{" "}
            وشوف كتبك المختارة.
          </p>
        </div>
      )}
    </AppShell>
  );
}
