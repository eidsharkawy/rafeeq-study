import { describe, expect, it } from "vitest";
import {
  applyBattleAnswer,
  battleRewardXp,
  initialBattle,
  villainForTotal,
  villainMaxHp,
} from "../battle-core";

describe("villainForTotal", () => {
  it("الشرير يقوى مع عدد الأسئلة", () => {
    expect(villainForTotal(3).tier).toBe(1);
    expect(villainForTotal(5).tier).toBe(1);
    expect(villainForTotal(6).tier).toBe(2);
    expect(villainForTotal(10).tier).toBe(2);
    expect(villainForTotal(11).tier).toBe(3);
    expect(villainForTotal(20).tier).toBe(3);
    expect(villainForTotal(21).tier).toBe(4);
    expect(villainForTotal(21).hitDamage).toBeGreaterThan(villainForTotal(3).hitDamage);
    // الاسم الأساسي ثابت في كل المستويات، واللقب بيتغير مع المستوى
    for (const total of [3, 8, 15, 30]) expect(villainForTotal(total).name).toBe("مشرط الشرير");
    expect(villainForTotal(3).title).toBe("قط الكسل");
    expect(villainForTotal(30).title).toBe("ملك القطط الشريرين");
    expect(villainForTotal(21).rewardXp).toBeGreaterThan(villainForTotal(3).rewardXp);
  });
});

describe("villainMaxHp", () => {
  it("يمشي حسب عدد الأسئلة بالظبط (× 10): 10 أسئلة = 100، 20 سؤال = 200", () => {
    expect(villainMaxHp(20)).toBe(200);
    expect(villainMaxHp(10)).toBe(100);
    expect(villainMaxHp(5)).toBe(50);
    expect(villainMaxHp(2)).toBe(20);
    expect(villainMaxHp(1)).toBe(10);
  });
});

describe("applyBattleAnswer", () => {
  it("الصح ينقص دم الشرير 10 لكل سؤال لحد الفوز، وبعدها الحالة تثبت", () => {
    const villain = villainForTotal(5);
    let s = initialBattle(5);
    expect(s.villainHp).toBe(50);
    s = applyBattleAnswer(s, true, villain);
    expect(s.villainHp).toBe(40);
    s = applyBattleAnswer(s, true, villain);
    s = applyBattleAnswer(s, true, villain);
    s = applyBattleAnswer(s, true, villain);
    expect(s.villainHp).toBe(10);
    expect(s.won).toBe(false);
    s = applyBattleAnswer(s, true, villain);
    expect(s.villainHp).toBe(0);
    expect(s.won).toBe(true);
    const after = applyBattleAnswer(s, false, villain);
    expect(after).toEqual(s);
  });

  it("الغلط ينقص دم رفيق، ولو خلص يقوم بنص دمه ويكمل من غير خسارة", () => {
    const villain = villainForTotal(30); // ضربة 30
    let s = initialBattle(30);
    s = applyBattleAnswer(s, false, villain);
    expect(s.rafiqHp).toBe(70);
    s = applyBattleAnswer(s, false, villain);
    s = applyBattleAnswer(s, false, villain);
    expect(s.rafiqHp).toBe(10);
    s = applyBattleAnswer(s, false, villain);
    expect(s.rafiqHp).toBe(50);
    expect(s.revives).toBe(1);
    expect(s.won).toBe(false);
  });
});

describe("battleRewardXp", () => {
  it("مكافأة حسب المستوى وقيمة آمنة لأي مدخل غريب", () => {
    expect(battleRewardXp(1)).toBe(15);
    expect(battleRewardXp(4)).toBe(30);
    expect(battleRewardXp(99)).toBe(15);
  });
});
