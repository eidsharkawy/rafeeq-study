"use client";

import React, { useEffect, useState, useSyncExternalStore } from "react";
import { Download, Share, X } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const DISMISS_KEY = "rafeeq-install-dismissed-at";
const DISMISS_DAYS = 7;

function isStandalone(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

function isIosSafari(): boolean {
  const ua = navigator.userAgent;
  return /iphone|ipad|ipod/i.test(ua) && !/crios|fxios|edgios/i.test(ua);
}

/**
 * «ثبّت التطبيق» banner (phase 5). Shows only when the browser offers
 * installation (beforeinstallprompt on Android/Chrome) or, on iPhone/iPad
 * Safari, with the manual Share -> Add to Home Screen steps. Hidden when
 * already installed/standalone and for a week after dismissal.
 */
type InstallEnv = "standalone" | "dismissed" | "ios" | "other";

function readInstallEnv(): InstallEnv {
  if (isStandalone()) return "standalone";
  try {
    const dismissedAt = Number(localStorage.getItem(DISMISS_KEY) || 0);
    if (dismissedAt && Date.now() - dismissedAt < DISMISS_DAYS * 24 * 3600 * 1000) return "dismissed";
  } catch {
    // storage unavailable: fall through to the platform checks
  }
  return isIosSafari() ? "ios" : "other";
}

export function InstallPrompt() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [gone, setGone] = useState(false);

  // Install availability lives outside React (window / localStorage):
  // read it as an external store — "" on the server, the real env on the client.
  const env = useSyncExternalStore<InstallEnv | "">(
    () => () => {},
    () => readInstallEnv(),
    () => ""
  );
  const iosHint = env === "ios";

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setGone(true);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (gone || env === "standalone" || env === "dismissed" || (!deferred && !iosHint)) return null;

  const dismiss = () => {
    localStorage.setItem(DISMISS_KEY, String(Date.now()));
    setGone(true);
  };

  const install = async () => {
    if (!deferred) return;
    await deferred.prompt();
    const choice = await deferred.userChoice.catch(() => null);
    setDeferred(null);
    setGone(true);
    if (choice?.outcome === "dismissed") dismiss();
  };

  return (
    <div className="no-print fixed bottom-3 inset-x-3 sm:inset-x-auto sm:left-3 z-[70] sm:max-w-sm" data-testid="install-prompt">
      <div className="tactile-card rounded-3xl p-4 flex items-start gap-3 shadow-xl border-2 border-[#146B5E]/30">
        <img src="/icons/icon-192.png" alt="" className="w-12 h-12 rounded-2xl shrink-0" />
        <div className="flex-1 space-y-1.5">
          <div className="font-extrabold text-[#1F242B] text-sm">ثبّت تطبيق رفيق على الموبايل 📱</div>
          {iosHint && !deferred ? (
            <p className="text-xs font-bold text-[#5C6370] leading-relaxed">
              دوس زر المشاركة <Share className="inline w-3.5 h-3.5 align-[-2px]" /> تحت في سفاري،
              وبعدين «إضافة إلى الشاشة الرئيسية» — وهيظهر رفيق كأيقونة زي أي تطبيق.
            </p>
          ) : (
            <>
              <p className="text-xs font-bold text-[#5C6370] leading-relaxed">
                هيفتح من أيقونة على الشاشة الرئيسية على طول، من غير ما تدور عليه في المتصفح.
              </p>
              <button
                type="button"
                onClick={install}
                className="tactile-btn tactile-btn-teal min-h-[44px] px-5 rounded-2xl text-sm font-extrabold inline-flex items-center gap-2 cursor-pointer"
              >
                <Download className="w-4 h-4" /> ثبّت التطبيق
              </button>
            </>
          )}
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label="إخفاء تنبيه التثبيت"
          className="p-1.5 rounded-lg text-[#8B8172] hover:text-[#1F242B] cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
