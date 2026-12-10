import { describe, expect, it } from "vitest";
import {
  consumeBackHandler,
  hasPreviousInApp,
  nextNavStack,
  parentPathFor,
  registerBackHandler,
  shouldShowBack,
} from "../back-nav";

describe("shouldShowBack", () => {
  it("يخفي الزرار في الرئيسية والدخول والأوفلاين", () => {
    expect(shouldShowBack("/")).toBe(false);
    expect(shouldShowBack("/login")).toBe(false);
    expect(shouldShowBack("/offline")).toBe(false);
  });

  it("يخفي الزرار في صفحات الطباعة والشهادات", () => {
    expect(shouldShowBack("/certificates/abc")).toBe(false);
    expect(shouldShowBack("/auto-certificates/abc")).toBe(false);
    expect(shouldShowBack("/quizzes/print/abc")).toBe(false);
    expect(shouldShowBack("/parent/weekly-report-print")).toBe(false);
    expect(shouldShowBack("/worksheet/abc")).toBe(false);
  });

  it("يظهر الزرار في الصفحات الفرعية", () => {
    for (const p of [
      "/stories",
      "/store",
      "/challenges",
      "/challenges/1",
      "/parent",
      "/folder/9",
      "/play/9/flashcards",
      "/homework",
      "/lectures/3",
      "/library",
      "/report",
      "/daily-review",
      "/kg",
      "/kg/unit-1",
      "/certificates",
    ]) {
      expect(shouldShowBack(p), p).toBe(true);
    }
  });
});

describe("parentPathFor", () => {
  it("يرجع للأب الطبيعي عند غياب التاريخ", () => {
    expect(parentPathFor("/stories")).toBe("/");
    expect(parentPathFor("/store")).toBe("/");
    expect(parentPathFor("/parent")).toBe("/");
    expect(parentPathFor("/folder/9")).toBe("/");
    expect(parentPathFor("/play/9/flashcards")).toBe("/folder/9");
    expect(parentPathFor("/homework/5")).toBe("/homework");
    expect(parentPathFor("/lectures/5")).toBe("/lectures");
    expect(parentPathFor("/challenges/5")).toBe("/challenges");
    expect(parentPathFor("/exam/5")).toBe("/exam");
    expect(parentPathFor("/quizzes/5")).toBe("/quizzes");
    expect(parentPathFor("/times-tables/7")).toBe("/times-tables");
    expect(parentPathFor("/kg/unit-1")).toBe("/kg");
    expect(parentPathFor("/kg/write")).toBe("/kg");
    expect(parentPathFor("/kg")).toBe("/");
    expect(parentPathFor("/parent/weekly-report-print")).toBe("/parent");
  });
});

describe("nextNavStack / hasPreviousInApp", () => {
  it("يبني المكدّس مع التنقل للأمام", () => {
    let s: string[] = [];
    s = nextNavStack(s, "/");
    s = nextNavStack(s, "/stories");
    s = nextNavStack(s, "/store");
    expect(s).toEqual(["/", "/stories", "/store"]);
    expect(hasPreviousInApp(s, "/store")).toBe(true);
  });

  it("الرجوع خطوة يحذف الحالي، والضغط تاني يرجع خطوة كمان", () => {
    let s = ["/", "/stories", "/store"];
    s = nextNavStack(s, "/stories");
    expect(s).toEqual(["/", "/stories"]);
    s = nextNavStack(s, "/");
    expect(s).toEqual(["/"]);
    expect(hasPreviousInApp(s, "/")).toBe(false);
  });

  it("إعادة التحميل على نفس الصفحة لا تغيّر المكدّس", () => {
    expect(nextNavStack(["/", "/stories"], "/stories")).toEqual(["/", "/stories"]);
  });

  it("رابط مباشر بلا تاريخ: لا توجد خطوة سابقة", () => {
    const s = nextNavStack([], "/stories");
    expect(hasPreviousInApp(s, "/stories")).toBe(false);
  });
});

describe("معالجات الحالة الداخلية", () => {
  it("أحدث معالج يستهلك الضغطة أولاً، وبعد إلغائه لا يستهلك", () => {
    let closed = false;
    const unregister = registerBackHandler(() => {
      closed = true;
      return true;
    });
    expect(consumeBackHandler()).toBe(true);
    expect(closed).toBe(true);
    unregister();
    expect(consumeBackHandler()).toBe(false);
  });
});
