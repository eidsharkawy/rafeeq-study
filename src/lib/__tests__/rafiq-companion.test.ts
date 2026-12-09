import { describe, expect, it } from "vitest";
import {
  ACCESSORY_ART,
  COMPANION_MESSAGES,
  RAFIQ_ANCHORS,
  RAFIQA_ANCHORS,
  accessoryBox,
  anchorsFor,
  parseRafiqCharacter,
  companionContextForRoute,
  parseCompanionMode,
  pickCompanionMessage,
  shouldShowCompanion,
  type RafiqMood,
} from "../rafiq-companion-core";
import { STORE_ITEMS } from "../next-ten-core";

const MOODS: RafiqMood[] = ["happy", "thinking", "sad"];
const wearables = STORE_ITEMS.filter((i) => i.slot !== "theme");

describe("accessory anchoring", () => {
  it("has drawn art for every wearable store item", () => {
    for (const item of wearables) expect(ACCESSORY_ART[item.id], item.id).toBeTruthy();
    expect(accessoryBox("theme-ocean", "happy")).toBeNull();
    expect(accessoryBox("nope", "happy")).toBeNull();
  });

  it("hats grip the forehead line and cover the head width in every mood", () => {
    for (const mood of MOODS) {
      const a = RAFIQ_ANCHORS[mood];
      for (const item of wearables.filter((i) => i.slot === "hat")) {
        const box = accessoryBox(item.id, mood)!;
        const gripY = box.top + box.height * ACCESSORY_ART[item.id].gripY;
        // Brim rests on the hairline — not floating above it.
        expect(Math.abs(gripY - a.foreheadY), `${item.id}/${mood}`).toBeLessThan(0.6);
        // Centred on the head (party hat is deliberately offset).
        const cx = box.left + box.width / 2;
        expect(Math.abs(cx - a.head.cx - (ACCESSORY_ART[item.id].offsetX ?? 0))).toBeLessThan(0.6);
        // Wide enough to sit on the head, never absurdly wider than it.
        expect(box.width).toBeGreaterThan(a.head.width * 0.55);
        expect(box.width).toBeLessThan(a.head.width * 1.2);
        // The drawing overlaps the hair (bottom below head top).
        expect(box.top + box.height).toBeGreaterThan(a.head.top);
      }
    }
  });

  it("glasses are centred exactly on the eyes in every mood", () => {
    for (const mood of MOODS) {
      const a = RAFIQ_ANCHORS[mood];
      for (const item of wearables.filter((i) => i.slot === "glasses")) {
        const box = accessoryBox(item.id, mood)!;
        expect(Math.abs(box.left + box.width / 2 - a.eyes.cx)).toBeLessThan(0.6);
        expect(Math.abs(box.top + box.height / 2 - a.eyes.cy)).toBeLessThan(0.6);
        expect(box.width).toBeGreaterThan(a.eyes.width);
      }
    }
  });

  it("outfit badges sit on the torso", () => {
    for (const mood of MOODS) {
      const a = RAFIQ_ANCHORS[mood];
      for (const item of wearables.filter((i) => i.slot === "outfit")) {
        const box = accessoryBox(item.id, mood)!;
        expect(Math.abs(box.left + box.width / 2 - a.torso.cx)).toBeLessThan(0.6);
        expect(box.top).toBeGreaterThan(a.head.bottom - 12);
        expect(box.top + box.height).toBeLessThanOrEqual(104);
      }
    }
  });

  it("placement is pure % — identical fit at floating/journey/store sizes", () => {
    // The same box scaled to 44px, 72px and 144px keeps every ratio.
    const box = accessoryBox("hat-cap", "happy")!;
    for (const size of [44, 72, 144]) {
      expect((box.width / 100) * size / size).toBeCloseTo(box.width / 100, 10);
      expect(box.left + box.width / 2).toBeCloseTo(RAFIQ_ANCHORS.happy.head.cx, 1);
    }
    // No NaN/Infinity anywhere, hats may rise above the art but bounded.
    for (const mood of MOODS)
      for (const item of wearables) {
        const b = accessoryBox(item.id, mood)!;
        for (const v of [b.left, b.top, b.width, b.height, b.rotate])
          expect(Number.isFinite(v)).toBe(true);
        expect(b.top).toBeGreaterThan(-32);
        expect(b.left).toBeGreaterThan(-12);
        expect(b.left + b.width).toBeLessThan(112);
      }
  });
});

describe("girl character (رفيقة) accessory anchoring", () => {
  it("parses character safely, defaulting to the boy", () => {
    expect(parseRafiqCharacter("girl")).toBe("girl");
    expect(parseRafiqCharacter("boy")).toBe("boy");
    expect(parseRafiqCharacter("junk")).toBe("boy");
    expect(parseRafiqCharacter(undefined)).toBe("boy");
    expect(anchorsFor("girl", "happy")).toBe(RAFIQA_ANCHORS.happy);
    expect(anchorsFor("boy", "happy")).toBe(RAFIQ_ANCHORS.happy);
  });
  it("hats grip her forehead and glasses centre on her eyes in every mood", () => {
    for (const mood of MOODS) {
      const a = RAFIQA_ANCHORS[mood];
      for (const item of wearables.filter((i) => i.slot === "hat")) {
        const box = accessoryBox(item.id, mood, "girl")!;
        const gripY = box.top + box.height * ACCESSORY_ART[item.id].gripY;
        expect(Math.abs(gripY - a.foreheadY), `${item.id}/${mood}`).toBeLessThan(0.6);
        expect(box.width).toBeGreaterThan(a.head.width * 0.55);
        expect(box.width).toBeLessThan(a.head.width * 1.2);
        expect(box.top + box.height).toBeGreaterThan(a.head.top);
      }
      for (const item of wearables.filter((i) => i.slot === "glasses")) {
        const box = accessoryBox(item.id, mood, "girl")!;
        expect(Math.abs(box.left + box.width / 2 - a.eyes.cx)).toBeLessThan(0.6);
        expect(Math.abs(box.top + box.height / 2 - a.eyes.cy)).toBeLessThan(0.6);
      }
      for (const item of wearables.filter((i) => i.slot === "outfit")) {
        const box = accessoryBox(item.id, mood, "girl")!;
        expect(Math.abs(box.left + box.width / 2 - a.torso.cx)).toBeLessThan(0.6);
        expect(box.top + box.height).toBeLessThanOrEqual(104);
      }
      for (const item of wearables) {
        const b = accessoryBox(item.id, mood, "girl")!;
        for (const v of [b.left, b.top, b.width, b.height, b.rotate]) expect(Number.isFinite(v)).toBe(true);
        expect(b.top).toBeGreaterThan(-32);
        expect(b.left).toBeGreaterThan(-12);
        expect(b.left + b.width).toBeLessThan(112);
      }
    }
  });
});

describe("floating companion visibility", () => {
  it("shows on kid screens", () => {
    for (const p of ["/", "/store", "/journey", "/levels", "/daily-review", "/play/abc/quiz", "/kg", "/weak-words", "/assistant", "/season", "/honor", "/exam-plan"])
      expect(shouldShowCompanion(p), p).toBe(true);
  });
  it("hides on login, parent admin, timed exam and print pages", () => {
    for (const p of ["/login", "/parent", "/parent/weekly-report-print", "/exam", "/exam/123", "/quizzes/print/9", "/worksheet/4", "/certificates/2", "/auto-certificates/2", "/offline", "/privacy", "/terms", null, undefined, ""])
      expect(shouldShowCompanion(p as string), String(p)).toBe(false);
  });
  it("parses the per-child mode safely", () => {
    expect(parseCompanionMode("mini")).toBe("mini");
    expect(parseCompanionMode("hidden")).toBe("hidden");
    expect(parseCompanionMode("full")).toBe("full");
    expect(parseCompanionMode("junk")).toBe("full");
    expect(parseCompanionMode(undefined)).toBe("full");
  });
});

describe("companion messages", () => {
  it("every context has short Arabic encouragement", () => {
    for (const [ctx, list] of Object.entries(COMPANION_MESSAGES)) {
      expect(list.length, ctx).toBeGreaterThan(1);
      for (const m of list) {
        expect(m.length).toBeLessThan(70);
        expect(/[\u0600-\u06FF]/.test(m)).toBe(true);
      }
    }
  });
  it("picking is deterministic and rotates", () => {
    expect(pickCompanionMessage("correct", 0)).toBe(COMPANION_MESSAGES.correct[0]);
    expect(pickCompanionMessage("correct", 1)).toBe(COMPANION_MESSAGES.correct[1]);
    expect(pickCompanionMessage("wrong", -1)).toBe(COMPANION_MESSAGES.wrong[1]);
  });
  it("route contexts: start, store, journey, before exam, quiet elsewhere", () => {
    expect(companionContextForRoute("/")).toBe("start");
    expect(companionContextForRoute("/store")).toBe("store");
    expect(companionContextForRoute("/journey")).toBe("journey");
    expect(companionContextForRoute("/levels")).toBe("journey");
    expect(companionContextForRoute("/exam-plan")).toBe("beforeExam");
    expect(companionContextForRoute("/finals-revision")).toBe("beforeExam");
    expect(companionContextForRoute("/library")).toBeNull();
    expect(companionContextForRoute("/play/x/y")).toBeNull();
  });
});
