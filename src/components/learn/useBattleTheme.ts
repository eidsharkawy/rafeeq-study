"use client";

import { useCallback, useEffect, useState } from "react";
import {
  BATTLE_THEME_EVENT,
  DEFAULT_BATTLE_THEME,
  battleThemeStorageKey,
  getBattleTheme,
  parseBattleTheme,
  type BattleThemeId,
} from "@/lib/game-characters";

export function useBattleTheme(childId: string | null | undefined) {
  const [themeId, setThemeId] = useState<BattleThemeId>(DEFAULT_BATTLE_THEME);

  useEffect(() => {
    const sync = () => {
      try {
        const stored = localStorage.getItem(battleThemeStorageKey(childId));
        setThemeId(parseBattleTheme(stored));
      } catch {
        setThemeId(DEFAULT_BATTLE_THEME);
      }
    };
    sync();
    window.addEventListener(BATTLE_THEME_EVENT, sync);
    return () => window.removeEventListener(BATTLE_THEME_EVENT, sync);
  }, [childId]);

  const setTheme = useCallback(
    (next: BattleThemeId) => {
      const safe = parseBattleTheme(next);
      setThemeId(safe);
      try {
        localStorage.setItem(battleThemeStorageKey(childId), safe);
      } catch {
        // storage unavailable
      }
      window.dispatchEvent(new Event(BATTLE_THEME_EVENT));
    },
    [childId]
  );

  return {
    themeId,
    theme: getBattleTheme(themeId),
    setTheme,
  };
}
