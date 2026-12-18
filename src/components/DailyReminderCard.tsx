"use client";

import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Bell, BellOff } from "lucide-react";
import { DEFAULT_REMINDER_TIME, msUntilReminder, shouldShowReminder } from "@/lib/reminder";

/**
 * Local daily reminder «مراجعة النهاردة جاهزة» (phase 5).
 *
 * Honest limits, also stated in the UI: there is no push server, so this is
 * not a real push notification. It fires only while the app/PWA is open
 * (timer until the chosen time) or immediately when the app is opened after
 * that time and today's review is still waiting. Opt-in only, per device.
 */
const PREF_KEY = "rafeeq-reminder";
const LAST_SHOWN_KEY = "rafeeq-reminder-last-shown";

interface Prefs {
  enabled: boolean;
  time: string;
}

function parsePrefs(raw: string | null): Prefs {
  try {
    const parsed = JSON.parse(raw || "{}") as Partial<Prefs>;
    return { enabled: parsed.enabled === true, time: parsed.time || DEFAULT_REMINDER_TIME };
  } catch {
    return { enabled: false, time: DEFAULT_REMINDER_TIME };
  }
}

function loadPrefs(): Prefs {
  try {
    return parsePrefs(localStorage.getItem(PREF_KEY));
  } catch {
    return { enabled: false, time: DEFAULT_REMINDER_TIME };
  }
}

const subscribeStorage = (onChange: () => void) => {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
};
const noSubscribe = () => () => {};

function todayKey(): string {
  return new Intl.DateTimeFormat("en-CA").format(new Date());
}

async function showReminder(dueCount: number) {
  const title = "مراجعة النهاردة جاهزة 📚";
  const body =
    dueCount > 0
      ? `عندك ${dueCount} حاجة محتاجة مراجعة النهارده. يلا بينا يا بطل!`
      : "مراجعة النهاردة مستنياك في رفيق. يلا بينا يا بطل!";
  const options: NotificationOptions = {
    body,
    icon: "/icons/icon-192.png",
    badge: "/icons/icon-192.png",
    tag: "rafeeq-daily-review",
    data: { url: "/daily-review" },
  };
  try {
    const reg = await navigator.serviceWorker?.ready;
    if (reg) {
      await reg.showNotification(title, options);
      return;
    }
  } catch {
    /* fall through to the plain Notification constructor */
  }
  new Notification(title, options);
}

export function DailyReminderCard() {
  // Prefs / permission / support all live outside React (localStorage +
  // the Notification API): read them as external stores, with in-session
  // overrides for the values this card itself changes.
  const storedPrefsRaw = useSyncExternalStore(
    subscribeStorage,
    () => {
      try {
        return localStorage.getItem(PREF_KEY);
      } catch {
        return null;
      }
    },
    () => null
  );
  const [prefsOverride, setPrefsOverride] = useState<Prefs | null>(null);
  const prefs = prefsOverride ?? parsePrefs(storedPrefsRaw);
  const setPrefs = (p: Prefs) => setPrefsOverride(p);
  const permissionSnapshot = useSyncExternalStore<string>(
    noSubscribe,
    () => ("Notification" in window ? Notification.permission : "default"),
    () => "default"
  );
  const [permissionOverride, setPermissionOverride] = useState<string | null>(null);
  const permission = permissionOverride ?? permissionSnapshot;
  const setPermission = (p: string) => setPermissionOverride(p);
  const supported = useSyncExternalStore<boolean>(
    noSubscribe,
    () => "Notification" in window,
    () => true
  );
  const [msg, setMsg] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const maybeRemind = useCallback(async (p: Prefs) => {
    if (!("Notification" in window)) return;
    let dueCount = -1;
    try {
      const res = await fetch("/api/learn/daily?summary=1", { cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        dueCount = Number(json?.summary?.count ?? -1);
      }
    } catch {
      /* unknown count: reminder logic still allows it */
    }
    const now = new Date();
    const show = shouldShowReminder({
      enabled: p.enabled,
      permission: Notification.permission,
      nowMinutes: now.getHours() * 60 + now.getMinutes(),
      time: p.time,
      lastShownDay: localStorage.getItem(LAST_SHOWN_KEY) || "",
      today: todayKey(),
      dueCount,
    });
    if (show) {
      localStorage.setItem(LAST_SHOWN_KEY, todayKey());
      await showReminder(dueCount);
    }
  }, []);

  const schedule = useCallback(
    (p: Prefs) => {
      if (timer.current) clearTimeout(timer.current);
      if (!p.enabled) return;
      const wait = msUntilReminder(new Date(), p.time);
      if (wait !== null) {
        timer.current = setTimeout(() => void maybeRemind(p), Math.min(wait, 2_147_483_647));
      }
    },
    [maybeRemind]
  );

  useEffect(() => {
    if (!("Notification" in window)) return;
    const p = loadPrefs();
    if (p.enabled) {
      void maybeRemind(p); // opened after the chosen time?
      schedule(p); // still open when the time comes?
    }
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [maybeRemind, schedule]);

  const save = (p: Prefs) => {
    setPrefs(p);
    localStorage.setItem(PREF_KEY, JSON.stringify(p));
    schedule(p);
  };

  const toggle = async () => {
    setMsg("");
    if (prefs.enabled) {
      save({ ...prefs, enabled: false });
      setMsg("التذكير اتقفل على الجهاز ده.");
      return;
    }
    if (!("Notification" in window)) return;
    const perm = await Notification.requestPermission().catch(() => "denied" as NotificationPermission);
    setPermission(perm);
    if (perm !== "granted") {
      setMsg("المتصفح رفض إذن التنبيهات. فعّله من إعدادات المتصفح/الموبايل وبعدين جرّب تاني.");
      return;
    }
    save({ ...prefs, enabled: true });
    setMsg(`تمام! هنفكرك الساعة ${prefs.time} لو التطبيق مفتوح أو أول ما تفتحه بعدها.`);
  };

  return (
    <section className="mb-7 tactile-card rounded-3xl p-5 sm:p-6 space-y-3" data-testid="daily-reminder-card">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-[#E6A817]/20 text-[#9A6B16] flex items-center justify-center shrink-0">
            {prefs.enabled ? <Bell className="w-6 h-6" /> : <BellOff className="w-6 h-6" />}
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-[#1F242B]">تذكير مراجعة النهاردة</h2>
            <p className="text-xs sm:text-sm font-bold text-[#5C6370]">
              تنبيه خفيف «مراجعة النهاردة جاهزة» — اختياري، وبيشتغل على الجهاز ده بس.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs font-extrabold text-[#5C6370] flex items-center gap-1.5">
            الساعة
            <input
              type="time"
              value={prefs.time}
              disabled={!supported}
              onChange={(e) => save({ ...prefs, time: e.target.value || DEFAULT_REMINDER_TIME })}
              className="px-2 py-2 rounded-xl border border-[#E4D9C8] bg-[#FFFDF9] text-sm font-bold text-[#1F242B]"
            />
          </label>
          <button
            type="button"
            onClick={toggle}
            disabled={!supported}
            aria-pressed={prefs.enabled}
            className={`tactile-btn min-h-[48px] px-5 rounded-2xl text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 ${
              prefs.enabled ? "tactile-btn-teal" : "tactile-btn-soft"
            }`}
          >
            {prefs.enabled ? <Bell className="w-4 h-4" /> : <BellOff className="w-4 h-4" />}
            التذكير: {prefs.enabled ? "شغّال" : "مقفول"}
          </button>
        </div>
      </div>
      {!supported && (
        <p className="text-xs font-bold text-[#C93B3B]">
          المتصفح ده مش بيدعم التنبيهات. على آيفون: ثبّت التطبيق الأول من «إضافة إلى الشاشة الرئيسية» وبعدين افتحه من الأيقونة.
        </p>
      )}
      {supported && permission === "denied" && !prefs.enabled && (
        <p className="text-xs font-bold text-[#C93B3B]">
          إذن التنبيهات مرفوض من المتصفح — فعّله من إعدادات الموقع في المتصفح عشان التذكير يشتغل.
        </p>
      )}
      {msg && <p className="text-xs font-bold text-[#146B5E]">{msg}</p>}
      <p className="text-[11px] sm:text-xs font-bold text-[#8B8172] leading-relaxed">
        بصراحة: ده تذكير محلي مش إشعار Push من سيرفر، فمش هيوصلك والتطبيق مقفول خالص. هيظهر لو التطبيق
        مفتوح وقت التذكير، أو أول ما تفتحه بعد الوقت ده ولسه مراجعة النهاردة مستنياك — ومش هيزعجك لو خلصتها.
      </p>
    </section>
  );
}
