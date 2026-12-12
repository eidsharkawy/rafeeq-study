import { describe, expect, it } from "vitest";
import {
  BATTLE_THEMES,
  DEFAULT_BATTLE_THEME,
  battleThemeStorageKey,
  getBattleTheme,
  parseBattleTheme,
  shuffleDeterministic,
} from "../game-characters";

describe("game-characters themes", () => {
  it("provides five distinct selectable cartoon character pairs", () => {
    expect(BATTLE_THEMES.length).toBe(5);
    const ids = new Set(BATTLE_THEMES.map((t) => t.id));
    expect(ids.size).toBe(5);
    for (const theme of BATTLE_THEMES) {
      expect(theme.label.trim().length).toBeGreaterThan(2);
      expect(theme.heroNameMale.trim().length).toBeGreaterThan(2);
      expect(theme.villainName.trim().length).toBeGreaterThan(2);
    }
  });

  it("parses valid themes and safely falls back to cat-mouse", () => {
    expect(parseBattleTheme("knight-dragon")).toBe("knight-dragon");
    expect(parseBattleTheme("explorer-dino")).toBe("explorer-dino");
    expect(parseBattleTheme("unknown")).toBe(DEFAULT_BATTLE_THEME);
    expect(parseBattleTheme(undefined)).toBe(DEFAULT_BATTLE_THEME);
    expect(getBattleTheme("astronaut-alien").villainName).toBe("كائن الفضاء");
  });

  it("scopes theme storage per child and shuffles deterministically", () => {
    expect(battleThemeStorageKey("c-1")).toBe("rafeeq-battle-theme:c-1");
    expect(battleThemeStorageKey(null)).toBe("rafeeq-battle-theme:default");
    const items = ["a", "b", "c", "d", "e"];
    const first = shuffleDeterministic(items, "seed-42");
    const second = shuffleDeterministic(items, "seed-42");
    expect(first).toEqual(second);
    expect([...first].sort()).toEqual([...items].sort());
  });
});
