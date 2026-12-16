"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { isOfflineResponse, postToServiceWorker } from "@/lib/pwa-client";
import type { ChildProfile, ParentAccount, PublicSettings } from "@/lib/types";
import {
  displayModeStorageKey,
  parseDisplayModeOverride,
  resolveDisplayMode,
  resolveUiDensity,
  type DisplayMode,
  type UiDensity,
} from "@/lib/kids-mode";
import {
  nextFontScale,
  parseFontScalePref,
  parseThemePref,
  type FontScalePref,
  type ThemePref,
} from "@/lib/eight-ideas-core";
import { parseCompanionMode, parseRafiqCharacter, type CompanionMode, type RafiqCharacter } from "@/lib/rafiq-companion-core";
import {
  DEFAULT_STUDENT_THEME,
  applyStudentThemeSelection,
  parseStudentTheme,
  resolveEffectiveStudentTheme,
  studentThemeCacheKey,
  type StudentThemeId,
} from "@/lib/student-themes";
import {
  DEFAULT_GAME_MODE,
  applyGameModeSelection,
  gameModeCacheKey,
  parseGameMode,
  parseGameModeCache,
} from "@/lib/school-world";
import { isPublicAuthRoute as checkPublicAuthRoute } from "@/lib/public-routes";
import { StudentLoginGate } from "./StudentLoginGate";
import { PageSkeleton } from "./PageSkeleton";

interface DashboardSummary {
  totalStars: number;
  streakDays: number;
  masteredWords: number;
  totalWords: number;
  weakWordsCount: number;
  lecturesCount?: number;
}

interface AppContextValue {
  settings: PublicSettings;
  authenticated: boolean;
  parentAccount: ParentAccount | null;
  isOwner: boolean;
  /** Parent quizzes feature (flag): owner only until switched on for everyone. */
  parentQuizzesEnabled: boolean;
  /** Teacher classes feature flag (off by default). */
  teacherClassesEnabled: boolean;
  isTeacher: boolean;
  studyPlanEnabled: boolean;
  scienceLabEnabled: boolean;
  studentAuthenticated: boolean;
  loginRequired: boolean;
  hasConfiguredStudents: boolean;
  authLoaded: boolean;
  stats: DashboardSummary;
  childrenList: ChildProfile[];
  activeChild: ChildProfile | null;
  selectChild: (childId: string) => Promise<void>;
  studentLogout: () => Promise<void>;
  parentLogout: () => Promise<void>;
  soundMuted: boolean;
  toggleMute: () => void;
  /** «وضع الصغيرين»: bigger font/touch targets (auto from grade, toggle saved per child). */
  kidsMode: boolean;
  displayMode: DisplayMode;
  /** «بسيط» للصغيرين / «كامل» للكبار — كثافة الواجهة مش حجم الخط بس. */
  density: UiDensity;
  toggleKidsMode: () => void;
  /** الوضع الليلي وحجم الخط — محفوظة لكل طفل على السيرفر. */
  theme: ThemePref;
  fontScale: FontScalePref;
  toggleTheme: () => void;
  cycleFontScale: () => void;
  /** Floating Rafiq companion size/visibility, saved per child on the server. */
  companionMode: CompanionMode;
  setCompanionMode: (mode: CompanionMode) => void;
  /** Companion character per child: boy (default) or girl. */
  character: RafiqCharacter;
  setCharacter: (character: RafiqCharacter) => void;
  /** Effective student visual theme (retro on parent/public/logged-out routes). */
  studentTheme: StudentThemeId;
  /** Switch student visual theme immediately, persist per child, and revert on save failure. */
  setStudentTheme: (theme: StudentThemeId) => Promise<{ ok: boolean; error?: string }>;
  /** Optional School-world game mode preference, saved per child (false when no active child). */
  gameMode: boolean;
  /** Toggle School-world game mode optimistically, persist per child, and revert on save failure. */
  setGameMode: (enabled: boolean) => Promise<{ ok: boolean; error?: string }>;
  refreshState: () => Promise<void>;
}

const DEFAULT_SETTINGS: PublicSettings = {
  childName: "بطل المذاكرة",
  geminiModel: "gemini-3.8-flash",
  geminiExtractModel: "gemini-3.8-flash",
  geminiSmartModel: "gemini-4-hydrogen",
  ttsAccent: "en-US",
  soundEnabled: true,
  battleEnabled: true,
  pinConfigured: false,
  googleAuthConfigured: false,
  hasGeminiKey: false,
  maskedKey: "",
  geminiKeysCount: 0,
  maskedKeys: [],
};

const DEFAULT_STATS: DashboardSummary = {
  totalStars: 0,
  streakDays: 0,
  masteredWords: 0,
  totalWords: 0,
  weakWordsCount: 0,
  lecturesCount: 0,
};

const AppContext = createContext<AppContextValue>({
  settings: DEFAULT_SETTINGS,
  authenticated: false,
  parentAccount: null,
  isOwner: false,
  parentQuizzesEnabled: false,
  teacherClassesEnabled: false,
  isTeacher: false,
  studyPlanEnabled: false,
  scienceLabEnabled: false,
  studentAuthenticated: false,
  loginRequired: true,
  hasConfiguredStudents: true,
  authLoaded: false,
  stats: DEFAULT_STATS,
  childrenList: [],
  activeChild: null,
  selectChild: async () => {},
  studentLogout: async () => {},
  parentLogout: async () => {},
  soundMuted: false,
  toggleMute: () => {},
  kidsMode: false,
  displayMode: "standard",
  density: "full",
  toggleKidsMode: () => {},
  theme: "light",
  fontScale: "normal",
  toggleTheme: () => {},
  cycleFontScale: () => {},
  companionMode: "full",
  setCompanionMode: () => {},
  character: "boy",
  setCharacter: () => {},
  studentTheme: DEFAULT_STUDENT_THEME,
  setStudentTheme: async () => ({ ok: true }),
  gameMode: DEFAULT_GAME_MODE,
  setGameMode: async () => ({ ok: true }),
  refreshState: async () => {},
});

export function AppProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [settings, setSettings] = useState<PublicSettings>(DEFAULT_SETTINGS);
  const [authenticated, setAuthenticated] = useState(false);
  const [parentAccount, setParentAccount] = useState<ParentAccount | null>(null);
  const [isOwner, setIsOwner] = useState(false);
  const [parentQuizzesEnabled, setParentQuizzesEnabled] = useState(false);
  const [teacherClassesEnabled, setTeacherClassesEnabled] = useState(false);
  const [isTeacher, setIsTeacher] = useState(false);
  const [studyPlanEnabled, setStudyPlanEnabled] = useState(false);
  const [scienceLabEnabled, setScienceLabEnabled] = useState(false);
  const [studentAuthenticated, setStudentAuthenticated] = useState(false);
  const [loginRequired, setLoginRequired] = useState(true);
  const [hasConfiguredStudents, setHasConfiguredStudents] = useState(true);
  const [authLoaded, setAuthLoaded] = useState(false);
  const [stats, setStats] = useState<DashboardSummary>(DEFAULT_STATS);
  const [childrenList, setChildrenList] = useState<ChildProfile[]>([]);
  const [activeChildId, setActiveChildId] = useState<string>("");
  const [soundMuted, setSoundMuted] = useState(false);
  const [displayOverride, setDisplayOverride] = useState<DisplayMode | null>(null);
  const [theme, setTheme] = useState<ThemePref>("light");
  const [hasManualPublicTheme, setHasManualPublicTheme] = useState(false);
  const [fontScale, setFontScale] = useState<FontScalePref>("normal");
  const [companionMode, setCompanionModeState] = useState<CompanionMode>("full");
  const [character, setCharacterState] = useState<RafiqCharacter>("boy");
  const [savedStudentTheme, setSavedStudentTheme] = useState<StudentThemeId>(DEFAULT_STUDENT_THEME);
  const savedStudentThemeRef = useRef<StudentThemeId>(DEFAULT_STUDENT_THEME);
  const themeSaveSeqRef = useRef(0);
  useEffect(() => {
    savedStudentThemeRef.current = savedStudentTheme;
  }, [savedStudentTheme]);

  const [savedGameMode, setSavedGameMode] = useState<boolean>(DEFAULT_GAME_MODE);
  const savedGameModeRef = useRef<boolean>(DEFAULT_GAME_MODE);
  const gameModeSaveSeqRef = useRef(0);
  useEffect(() => {
    savedGameModeRef.current = savedGameMode;
  }, [savedGameMode]);

  const refreshState = useCallback(async () => {
    try {
      const [authRes, practiceRes, childrenRes] = await Promise.all([
        fetch("/api/auth/parent", { cache: "no-store" }),
        fetch("/api/practice", { cache: "no-store" }),
        fetch("/api/children", { cache: "no-store" }),
      ]);
      // Tell the service worker who is signed in (only from live, non-cached answers),
      // so it keeps offline data in that user's own cache and drops everyone else's.
      if (!isOfflineResponse(authRes) && !isOfflineResponse(childrenRes) && authRes.ok && childrenRes.ok) {
        const authPeek = await authRes.clone().json().catch(() => null);
        const childPeek = await childrenRes.clone().json().catch(() => null);
        const parentId = authPeek?.authenticated ? authPeek?.parent?.id || "parent" : "";
        const studentId = childPeek?.studentAuthenticated ? childPeek?.activeChildId || "" : "";
        postToServiceWorker({
          type: "identity",
          key: parentId ? `p:${parentId}` : studentId ? `s:${studentId}` : "",
        });
      }

      if (authRes.ok) {
        const data = await authRes.json();
        setAuthenticated(Boolean(data.authenticated));
        setParentAccount(data.parent || null);
        setIsOwner(Boolean(data.isOwner));
        setParentQuizzesEnabled(Boolean(data.parentQuizzesEnabled));
        setTeacherClassesEnabled(Boolean(data.teacherClassesEnabled));
        setIsTeacher(Boolean(data.isTeacher));
        setStudyPlanEnabled(Boolean(data.studyPlanEnabled));
        setScienceLabEnabled(Boolean(data.scienceLabEnabled));
        setSettings({
          childName: data.childName || "بطل المذاكرة",
          geminiModel: data.geminiExtractModel || data.geminiModel || "gemini-3.8-flash",
          geminiExtractModel: data.geminiExtractModel || data.geminiModel || "gemini-3.8-flash",
          geminiSmartModel: data.geminiSmartModel || "gemini-4-hydrogen",
          ttsAccent: data.ttsAccent === "en-GB" ? "en-GB" : "en-US",
          soundEnabled: data.soundEnabled !== false,
          battleEnabled: data.battleEnabled !== false,
          pinConfigured: Boolean(data.pinConfigured),
          googleAuthConfigured: Boolean(data.googleAuthConfigured),
          hasGeminiKey: Boolean(data.hasGeminiKey),
          maskedKey: data.maskedKey || "",
          geminiKeysCount: Number(data.geminiKeysCount || 0),
          maskedKeys: Array.isArray(data.maskedKeys) ? data.maskedKeys : [],
        });
      }

      if (practiceRes.ok) {
        const pData = await practiceRes.json();
        if (pData.stats) {
          setStats({
            totalStars: Number(pData.stats.totalStars || 0),
            streakDays: Number(pData.stats.streakDays || 0),
            masteredWords: Number(pData.stats.masteredWords || 0),
            totalWords: Number(pData.stats.totalWords || 0),
            weakWordsCount: Number(pData.stats.weakWordsCount || 0),
            lecturesCount: Number(pData.stats.lecturesCount || 0),
          });
        }
      } else {
        setStats(DEFAULT_STATS);
      }

      if (childrenRes.ok) {
        const cData = await childrenRes.json();
        setChildrenList(Array.isArray(cData.children) ? cData.children : []);
        setActiveChildId(cData.activeChildId || "");
        setStudentAuthenticated(Boolean(cData.studentAuthenticated));
        setLoginRequired(cData.loginRequired !== false);
        setHasConfiguredStudents(Boolean(cData.hasConfiguredStudents));
      }
    } catch {
      // Ignore transient network errors
    } finally {
      setAuthLoaded(true);
    }
  }, []);

  const selectChild = useCallback(
    async (childId: string) => {
      try {
        const res = await fetch("/api/children/select", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ childId }),
        });
        if (res.ok) {
          setActiveChildId(childId);
          await refreshState();
        }
      } catch {
        // Ignore network errors
      }
    },
    [refreshState]
  );

  const studentLogout = useCallback(async () => {
    try {
      postToServiceWorker({ type: "logout" });
      await fetch("/api/auth/student", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "logout" }),
      });
    } catch {
      // Ignore network errors
    } finally {
      setStudentAuthenticated(false);
      setChildrenList([]);
      setActiveChildId("");
      setSavedStudentTheme(DEFAULT_STUDENT_THEME);
      setSavedGameMode(DEFAULT_GAME_MODE);
      savedGameModeRef.current = DEFAULT_GAME_MODE;
      setStats(DEFAULT_STATS);
      await refreshState();
    }
  }, [refreshState]);

  const parentLogout = useCallback(async () => {
    try {
      postToServiceWorker({ type: "logout" });
      await fetch("/api/auth/parent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "logout" }),
      });
    } catch {
      // Ignore network errors
    } finally {
      setAuthenticated(false);
      setParentAccount(null);
      setIsOwner(false);
      setIsTeacher(false);
      setStudentAuthenticated(false);
      setChildrenList([]);
      setActiveChildId("");
      setSavedStudentTheme(DEFAULT_STUDENT_THEME);
      setSavedGameMode(DEFAULT_GAME_MODE);
      savedGameModeRef.current = DEFAULT_GAME_MODE;
      setStats(DEFAULT_STATS);
      await refreshState();
    }
  }, [refreshState]);

  const activeChild = useMemo(
    () => childrenList.find((c) => c.id === activeChildId) || childrenList[0] || null,
    [childrenList, activeChildId]
  );

  useEffect(() => {
    refreshState();
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.getVoices();
    }
  }, [refreshState]);

  const toggleMute = useCallback(() => {
    setSoundMuted((prev) => !prev);
  }, []);

  // «وضع الصغيرين»: auto from the child's grade; a manual toggle is saved per child.
  useEffect(() => {
    try {
      setDisplayOverride(
        parseDisplayModeOverride(window.localStorage.getItem(displayModeStorageKey(activeChildId)))
      );
    } catch {
      setDisplayOverride(null);
    }
  }, [activeChildId]);

  const displayMode = resolveDisplayMode(activeChild?.grade_level, displayOverride);

  const density = resolveUiDensity(activeChild?.grade_level, displayOverride);
  useEffect(() => {
    document.documentElement.dataset.displayMode = displayMode;
    document.documentElement.dataset.density = density;
  }, [displayMode, density]);

  const toggleKidsMode = useCallback(() => {
    const next: DisplayMode = displayMode === "kids" ? "standard" : "kids";
    setDisplayOverride(next);
    try {
      window.localStorage.setItem(displayModeStorageKey(activeChildId), next);
    } catch {
      // storage unavailable: the toggle still applies for this session
    }
  }, [displayMode, activeChildId]);

  // الوضع الليلي والخط الأكبر: تفضيلات لكل طفل محفوظة على السيرفر،
  // وفي الصفحات العامة (قبل الدخول) نتبع تفضيل النظام prefers-color-scheme
  // أو الاختيار اليدوي المحفوظ محلياً.
  useEffect(() => {
    if (activeChildId) return;
    if (typeof window === "undefined") return;
    let stored: string | null = null;
    try {
      stored = window.localStorage.getItem("rafiq-public-theme");
    } catch {
      stored = null;
    }
    if (stored === "dark" || stored === "light") {
      setHasManualPublicTheme(true);
      setTheme(stored);
      return;
    }
    setHasManualPublicTheme(false);
    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    if (!mq) return;
    setTheme(mq.matches ? "dark" : "light");
    const onChange = (e: MediaQueryListEvent) => {
      setTheme(e.matches ? "dark" : "light");
    };
    mq.addEventListener?.("change", onChange);
    return () => {
      mq.removeEventListener?.("change", onChange);
    };
  }, [activeChildId, hasManualPublicTheme]);

  useEffect(() => {
    if (!activeChildId) {
      setSavedStudentTheme(DEFAULT_STUDENT_THEME);
      setSavedGameMode(DEFAULT_GAME_MODE);
      savedGameModeRef.current = DEFAULT_GAME_MODE;
      return;
    }
    // Same-student localStorage cache only: prevents flash on reload without
    // ever letting one student's cached theme override a different student.
    let cachedTheme: StudentThemeId = DEFAULT_STUDENT_THEME;
    let cachedGameMode: boolean = DEFAULT_GAME_MODE;
    try {
      const raw = window.localStorage.getItem(studentThemeCacheKey(activeChildId));
      cachedTheme = raw ? parseStudentTheme(raw) : DEFAULT_STUDENT_THEME;
      const rawGame = window.localStorage.getItem(gameModeCacheKey(activeChildId));
      cachedGameMode = parseGameModeCache(rawGame);
    } catch {
      cachedTheme = DEFAULT_STUDENT_THEME;
      cachedGameMode = DEFAULT_GAME_MODE;
    }
    setSavedStudentTheme(cachedTheme);
    savedStudentThemeRef.current = cachedTheme;
    // Reset to per-child cache (defaults to false for another child) until server responds.
    setSavedGameMode(cachedGameMode);
    savedGameModeRef.current = cachedGameMode;

    let alive = true;
    fetch("/api/display-prefs", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!alive || !j) return;
        setTheme(parseThemePref(j.theme));
        setFontScale(parseFontScalePref(j.fontScale));
        setCompanionModeState(parseCompanionMode(j.companion));
        setCharacterState(parseRafiqCharacter(j.character));
        const serverStudentTheme = parseStudentTheme(j.studentTheme);
        setSavedStudentTheme(serverStudentTheme);
        savedStudentThemeRef.current = serverStudentTheme;
        const serverGameMode = parseGameMode(j.gameMode);
        setSavedGameMode(serverGameMode);
        savedGameModeRef.current = serverGameMode;
        try {
          window.localStorage.setItem(studentThemeCacheKey(activeChildId), serverStudentTheme);
          window.localStorage.setItem(gameModeCacheKey(activeChildId), String(serverGameMode));
        } catch {
          // ignore storage unavailability
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [activeChildId]);

  const studentTheme = resolveEffectiveStudentTheme({
    savedTheme: savedStudentTheme,
    activeChildId,
    pathname,
  });

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.fontScale = fontScale;
    document.documentElement.dataset.studentTheme = studentTheme;
  }, [theme, fontScale, studentTheme]);

  const saveDisplayPrefs = useCallback((next: { theme: ThemePref; fontScale: FontScalePref }) => {
    fetch("/api/display-prefs", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(next),
    }).catch(() => {});
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next: ThemePref = prev === "dark" ? "light" : "dark";
      if (activeChildId) {
        saveDisplayPrefs({ theme: next, fontScale });
      } else {
        setHasManualPublicTheme(true);
        try {
          window.localStorage.setItem("rafiq-public-theme", next);
        } catch {
          // ignore storage unavailability
        }
      }
      return next;
    });
  }, [activeChildId, fontScale, saveDisplayPrefs]);

  const cycleFontScale = useCallback(() => {
    setFontScale((prev) => {
      const next = nextFontScale(prev);
      saveDisplayPrefs({ theme, fontScale: next });
      return next;
    });
  }, [theme, saveDisplayPrefs]);

  const setCompanionMode = useCallback((mode: CompanionMode) => {
    setCompanionModeState(mode);
    fetch("/api/display-prefs", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ companion: mode }),
    }).catch(() => {});
  }, []);

  const setCharacter = useCallback((next: RafiqCharacter) => {
    setCharacterState(next);
    fetch("/api/display-prefs", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ character: next }),
    }).catch(() => {});
  }, []);

  const setStudentTheme = useCallback(
    async (next: StudentThemeId): Promise<{ ok: boolean; error?: string }> => {
      const reqId = ++themeSaveSeqRef.current;
      const applyLocally = (value: StudentThemeId) => {
        setSavedStudentTheme(value);
        savedStudentThemeRef.current = value;
        if (activeChildId) {
          try {
            window.localStorage.setItem(studentThemeCacheKey(activeChildId), value);
          } catch {
            // ignore storage unavailability
          }
        }
      };
      const result = await applyStudentThemeSelection({
        previous: savedStudentThemeRef.current,
        next,
        apply: applyLocally,
        isLatest: () => reqId === themeSaveSeqRef.current,
        save: async (themeToSave) => {
          const res = await fetch("/api/display-prefs", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ studentTheme: themeToSave }),
          });
          if (!res.ok) return { ok: false };
          const j = await res.json().catch(() => null);
          return { ok: true, confirmed: j?.studentTheme ?? themeToSave };
        },
      });
      return result.ok ? { ok: true } : { ok: false, error: result.error };
    },
    [activeChildId]
  );

  const setGameMode = useCallback(
    async (next: boolean): Promise<{ ok: boolean; error?: string }> => {
      const reqId = ++gameModeSaveSeqRef.current;
      const applyLocally = (value: boolean) => {
        setSavedGameMode(value);
        savedGameModeRef.current = value;
        if (activeChildId) {
          try {
            window.localStorage.setItem(gameModeCacheKey(activeChildId), String(value));
          } catch {
            // ignore storage unavailability
          }
        }
      };
      const result = await applyGameModeSelection({
        previous: savedGameModeRef.current,
        next,
        apply: applyLocally,
        isLatest: () => reqId === gameModeSaveSeqRef.current,
        save: async (modeToSave) => {
          const res = await fetch("/api/display-prefs", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ gameMode: modeToSave }),
          });
          if (!res.ok) return { ok: false };
          const j = await res.json().catch(() => null);
          return { ok: true, confirmed: j?.gameMode ?? modeToSave };
        },
      });
      return result.ok ? { ok: true } : { ok: false, error: result.error };
    },
    [activeChildId]
  );

  const gameMode = activeChildId ? savedGameMode : DEFAULT_GAME_MODE;

  const isPublicAuthRoute = checkPublicAuthRoute(pathname);
  const mustShowStudentLogin =
    !isPublicAuthRoute && authLoaded && !studentAuthenticated && !authenticated;

  return (
    <AppContext.Provider
      value={{
        settings,
        authenticated,
        parentAccount,
        isOwner,
        parentQuizzesEnabled,
        teacherClassesEnabled,
        isTeacher,
        studyPlanEnabled,
        scienceLabEnabled,
        studentAuthenticated,
        loginRequired,
        hasConfiguredStudents,
        authLoaded,
        stats,
        childrenList,
        activeChild,
        selectChild,
        studentLogout,
        parentLogout,
        soundMuted: soundMuted || !settings.soundEnabled,
        toggleMute,
        kidsMode: displayMode === "kids",
        displayMode,
        density,
        toggleKidsMode,
        theme,
        fontScale,
        toggleTheme,
        cycleFontScale,
        companionMode,
        setCompanionMode,
        character,
        setCharacter,
        studentTheme,
        setStudentTheme,
        gameMode,
        setGameMode,
        refreshState,
      }}
    >
      {!isPublicAuthRoute && !authLoaded ? (
        <div className="min-h-dvh bg-[#FAF6EE]">
          <PageSkeleton label="جاري تحميل الحساب" />
        </div>
      ) : mustShowStudentLogin ? (
        <StudentLoginGate />
      ) : (
        children
      )}
    </AppContext.Provider>
  );
}

export function useApp() {
  return useContext(AppContext);
}
