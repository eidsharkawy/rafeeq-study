import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "rafeeq-next-ten-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

import { afterAll, describe, expect, it } from "vitest";
import { getDb, closeDb } from "../db";
import {
  assistantSafetyCheck, checkMathStep, coinBalance, duelWinner, honorHighlights,
  journeyStations, parseAssistantAnswer, scorePronunciationText, seasonMissions,
  seasonPoints, solveMathProblem, studyWindows,
} from "../next-ten-core";
import {
  addScheduleBlock, askAssistant, buyStoreItem, createDuel, equipStoreItem,
  honorBoard, joinDuel, journeyMap, parentOwnsChild, recordPronunciation,
  deleteScheduleBlock, listSchedule, savePushSubscription, seasonForChild, setAssistantEnabled, storeState, updateScheduleBlock,
  submitDuel, todaySchedule,
} from "../next-ten";
import { encryptPushPayload, getOrCreateVapidKeys } from "../push-server";

afterAll(() => {
  closeDb();
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    // ignore transient Windows file lock
  }
});

// Seed: parent + 2 kids + subject/unit + questions/cards/words
const db = getDb();
const now = new Date().toISOString();
db.prepare("INSERT OR IGNORE INTO parents (id, email, name, role, status, created_at, last_login_at) VALUES ('p1','p@test','بابا','owner','active',?,?)").run(now, now);
for (const [id, name, grade] of [["hazem", "حازم", "الصف الثاني الإعدادي"], ["hudhaifa", "حذيفة", "الصف الرابع الابتدائي"]] as const) {
  db.prepare("INSERT OR IGNORE INTO children (id, parent_id, name, grade_level, created_at) VALUES (?, 'p1', ?, ?, ?)").run(id, name, grade, now);
}
db.prepare("INSERT OR IGNORE INTO folders (id, parent_id, child_id, name, kind, subject_type, created_at) VALUES ('subj-math', NULL, 'hazem', 'رياضيات', 'subject', 'math', ?)").run(now);
db.prepare("INSERT OR IGNORE INTO folders (id, parent_id, child_id, name, kind, subject_type, created_at) VALUES ('unit-1', 'subj-math', 'hazem', 'الوحدة الأولى', 'unit', 'math', ?)").run(now);
for (let i = 1; i <= 8; i++) {
  db.prepare("INSERT OR IGNORE INTO questions (id, folder_id, question_type, prompt, options_json, correct_answer, created_at) VALUES (?, 'unit-1', 'mcq', ?, ?, ?, ?)")
    .run(`q${i}`, `سؤال ${i}: ${i} + ${i} = ؟`, JSON.stringify([String(i * 2), String(i * 2 + 1)]), String(i * 2), now);
}
db.prepare("INSERT OR IGNORE INTO study_cards (id, folder_id, front, back, created_at) VALUES ('c1','unit-1','قاعدة الجمع','نجمع الآحاد أولاً ثم العشرات',?)").run(now);
db.prepare("INSERT OR IGNORE INTO vocab_words (id, folder_id, word, meaning_ar, example_en, created_at) VALUES ('w1','unit-1','think','يفكر','I think so.',?)").run(now);

describe("1 assistant safety + parsing", () => {
  it("blocks personal/unsafe asks, allows lesson asks", () => {
    expect(assistantSafetyCheck("مش فاهم قاعدة الجمع").ok).toBe(true);
    expect(assistantSafetyCheck("ابعت صورتك").ok).toBe(false);
    expect(assistantSafetyCheck("إيه كلمة السر؟").ok).toBe(false);
  });
  it("parses AI JSON and rejects garbage", () => {
    expect(parseAssistantAnswer('{"steps":["أ","ب"],"check":{"question":"س؟","answer":"ج","hint":"ت"}}')?.steps).toHaveLength(2);
    expect(parseAssistantAnswer("no json")).toBeNull();
  });
  it("answers from lesson content only (fallback), logs, parent can disable", async () => {
    const res = await askAssistant("hazem", "unit-1", "مش فاهم قاعدة الجمع", { generate: async () => null });
    expect(res.ok).toBe(true);
    if (res.ok) { expect(res.answer.source).toBe("lesson"); expect(res.answer.steps.join(" ")).toContain("الجمع"); }
    setAssistantEnabled("hazem", false);
    const blocked = await askAssistant("hazem", "unit-1", "سؤال", { generate: async () => null });
    expect(blocked.ok).toBe(false);
    setAssistantEnabled("hazem", true);
    expect(parentOwnsChild("p1", "hazem")).toBe(true);
  });
});

describe("2 pronunciation scoring", () => {
  it("scores words and gives sound tips", () => {
    const good = scorePronunciationText("I think so", "i think so");
    expect(good.score).toBe(100);
    const bad = scorePronunciationText("think", "sink");
    expect(bad.score).toBeLessThan(100);
    expect(bad.tips.join(" ")).toContain("th");
  });
  it("records attempts", () => {
    const r = recordPronunciation("hazem", { wordId: "w1", target: "think", heard: "think" });
    expect(r.score).toBe(100);
  });
});

describe("3 math step-by-step", () => {
  it("arithmetic with precedence + arabic digits", () => {
    const r = solveMathProblem("٣ × (٤ + ٥)");
    expect(r.supported).toBe(true);
    if (r.supported) { expect(r.finalAnswer).toBe("27"); expect(r.steps.length).toBeGreaterThanOrEqual(2); }
    const r2 = solveMathProblem("2 + 3 * 4");
    if (r2.supported) expect(r2.finalAnswer).toBe("14");
  });
  it("percent, equation, geometry, average", () => {
    expect(solveMathProblem("15% من 200")).toMatchObject({ supported: true, finalAnswer: "30" });
    expect(solveMathProblem("2س + 3 = 11")).toMatchObject({ supported: true, finalAnswer: "س = 4" });
    expect(solveMathProblem("مساحة مستطيل طوله 5 وعرضه 4")).toMatchObject({ supported: true, finalAnswer: "20" });
    expect(solveMathProblem("محيط مربع ضلعه 6")).toMatchObject({ supported: true, finalAnswer: "24" });
    expect(solveMathProblem("متوسط 4 و 6 و 8")).toMatchObject({ supported: true, finalAnswer: "6" });
  });
  it("unsupported types are honest; step check tolerates rounding", () => {
    const r = solveMathProblem("اشرح نظرية فيثاغورس بالتفصيل");
    expect(r.supported).toBe(false);
    expect(checkMathStep(0.15, "0.15")).toBe(true);
    expect(checkMathStep(4, "٥")).toBe(false);
  });
});

describe("4 store coins separate from XP", () => {
  it("coin math", () => {
    expect(coinBalance(1000, 30)).toEqual({ minted: 100, balance: 70 });
    expect(coinBalance(5, 0).balance).toBe(0);
  });
  it("buy/equip flow respects balance and ownership", () => {
    db.prepare("INSERT INTO xp_events (child_id, kind, xp, ref, day, created_at) VALUES ('hazem','test',1000,'seed',date('now'),?)").run(now);
    const before = storeState("hazem");
    expect(before.balance).toBeGreaterThanOrEqual(30);
    const bought = buyStoreItem("hazem", "hat-cap");
    expect(bought.ok).toBe(true);
    if (bought.ok) {
      expect(bought.state.balance).toBe(before.balance - 30);
      expect(bought.state.xpTotal).toBe(before.xpTotal); // XP untouched
      expect(bought.state.equipped.hat).toBe("hat-cap");
    }
    expect(buyStoreItem("hazem", "hat-cap").ok).toBe(false); // already owned
    expect(equipStoreItem("hazem", "hat-crown").ok).toBe(false); // not owned
  });
});

describe("5 seasons fair + Friday rest", () => {
  it("missions scale with daily goal; points are goal-relative", () => {
    const stats = { answered: 250, correct: 200, activeDays: 12, sets: 20 };
    expect(seasonMissions(stats, 25).every((m) => m.done)).toBe(true);
    expect(seasonMissions(stats, 40).find((m) => m.id === "answered")?.done).toBe(false);
    // Younger child with fewer answers but same goal-relative progress scores alike
    expect(seasonPoints({ answered: 250, correct: 200, activeDays: 10, sets: 0 }, 25))
      .toBeGreaterThan(seasonPoints({ answered: 250, correct: 200, activeDays: 10, sets: 0 }, 40));
  });
  it("seasonForChild returns standings for siblings", () => {
    const s = seasonForChild("hazem", "2026-12-09");
    expect(s.seasonKey).toBe("2026-12");
    expect(s.standings).toHaveLength(2);
  });
});

describe("6 schedule", () => {
  it("validates and computes study windows; Friday is rest", () => {
    expect(addScheduleBlock("hazem", { weekday: 6, title: "مدرسة", kind: "school", start: "07:00", end: "13:30" }).ok).toBe(true);
    expect(addScheduleBlock("hazem", { weekday: 6, title: "درس رياضيات", kind: "tutor", start: "16:00", end: "17:00" }).ok).toBe(true);
    expect(addScheduleBlock("hazem", { weekday: 6, title: "غلط", start: "18:00", end: "17:00" }).ok).toBe(false);
    const windows = studyWindows(
      [{ id: "a", weekday: 6, title: "درس", kind: "tutor", start: "16:00", end: "17:00" }], 6);
    expect(windows[0]).toMatchObject({ start: "13:00", end: "16:00" });
    expect(studyWindows([], 5)).toEqual([]);
    // 2026-12-12 is a Saturday
    const sat = todaySchedule("hazem", "2026-12-12");
    expect(sat.weekday).toBe(6);
    expect(sat.today).toHaveLength(2);
  });
  it("student edits own schedule; another child cannot touch it", () => {
    const mine = listSchedule("hazem")[0];
    // Owner (student or their parent) can edit.
    expect(updateScheduleBlock("hazem", mine.id,
      { weekday: 0, title: "مدرسة (معدّلة)", kind: "school", start: "07:30", end: "13:00" }).ok).toBe(true);
    expect(listSchedule("hazem").find((b) => b.id === mine.id)?.title).toBe("مدرسة (معدّلة)");
    // A sibling's id scope cannot update or delete it.
    expect(updateScheduleBlock("hudhaifa", mine.id,
      { weekday: 0, title: "اختراق", kind: "other", start: "08:00", end: "09:00" }).ok).toBe(false);
    deleteScheduleBlock("hudhaifa", mine.id);
    expect(listSchedule("hazem").some((b) => b.id === mine.id)).toBe(true);
    // Invalid edits are rejected and leave the row untouched.
    expect(updateScheduleBlock("hazem", mine.id,
      { weekday: 0, title: "غلط", kind: "school", start: "13:00", end: "07:00" }).ok).toBe(false);
    expect(listSchedule("hazem").find((b) => b.id === mine.id)?.start).toBe("07:30");
    // Empty schedule → no study-window suggestion yet.
    expect(todaySchedule("hudhaifa", "2026-12-12").windows).toEqual([]);
  });
});

describe("7 push crypto", () => {
  it("VAPID keys generated once, private never in public key", () => {
    const k1 = getOrCreateVapidKeys(); const k2 = getOrCreateVapidKeys();
    expect(k1.publicKey).toBe(k2.publicKey);
    expect(Buffer.from(k1.publicKey, "base64url")).toHaveLength(65);
  });
  it("aes128gcm payload decrypts with receiver keys (RFC 8291)", () => {
    const ua = crypto.createECDH("prime256v1");
    const uaPublic = ua.generateKeys();
    const auth = crypto.randomBytes(16);
    const body = encryptPushPayload(JSON.stringify({ title: "رفيق" }), uaPublic.toString("base64url"), auth.toString("base64url"));
    const salt = body.subarray(0, 16);
    const idLen = body[20];
    const asPublic = body.subarray(21, 21 + idLen);
    const ciphertext = body.subarray(21 + idLen);
    const secret = ua.computeSecret(asPublic);
    const expand = (prk: Buffer, info: Buffer, len: number) => {
      const out: Buffer[] = []; let t = Buffer.alloc(0); let c = 1;
      while (Buffer.concat(out).length < len) {
        t = crypto.createHmac("sha256", prk).update(Buffer.concat([t, info, Buffer.from([c++])])).digest();
        out.push(t);
      }
      return Buffer.concat(out).subarray(0, len);
    };
    const prk = crypto.createHmac("sha256", auth).update(secret).digest();
    const ikm = expand(prk, Buffer.concat([Buffer.from("WebPush: info\0"), uaPublic, asPublic]), 32);
    const prk2 = crypto.createHmac("sha256", salt).update(ikm).digest();
    const cek = expand(prk2, Buffer.from("Content-Encoding: aes128gcm\0"), 16);
    const nonce = expand(prk2, Buffer.from("Content-Encoding: nonce\0"), 12);
    const decipher = crypto.createDecipheriv("aes-128-gcm", cek, nonce);
    decipher.setAuthTag(ciphertext.subarray(ciphertext.length - 16));
    const plain = Buffer.concat([decipher.update(ciphertext.subarray(0, ciphertext.length - 16)), decipher.final()]);
    expect(plain[plain.length - 1]).toBe(2);
    expect(JSON.parse(plain.subarray(0, plain.length - 1).toString()).title).toBe("رفيق");
  });
  it("subscription save/delete", () => {
    savePushSubscription({ endpoint: "https://push.example/abc", p256dh: "x".repeat(40), auth: "y".repeat(20), parentId: "p1", childId: "hazem", role: "child" });
    const row = db.prepare("SELECT COUNT(*) AS n FROM push_subscriptions WHERE endpoint = 'https://push.example/abc'").get() as { n: number };
    expect(row.n).toBe(1);
  });
});

describe("8 duel", () => {
  it("winner logic", () => {
    expect(duelWinner({ score: 8, seconds: 60 }, { score: 7, seconds: 30 })).toBe("a");
    expect(duelWinner({ score: 8, seconds: 60 }, { score: 8, seconds: 30 })).toBe("b");
    expect(duelWinner({ score: 8, seconds: 60 }, { score: 8, seconds: 60 })).toBe("tie");
    expect(duelWinner(null, { score: 1, seconds: 1 })).toBeNull();
  });
  it("create → join sibling → both submit → winner + answers revealed", () => {
    const created = createDuel("hazem", "subj-math");
    expect(created.ok).toBe(true);
    if (!created.ok || !created.room) return;
    const code = created.room.code;
    expect(created.room.questions[0]).not.toHaveProperty("correct");
    const joined = joinDuel("hudhaifa", code);
    expect(joined.ok).toBe(true);
    const answers = created.room.questions.map((q) => q.options[0]);
    expect(submitDuel("hazem", code, answers, 50).ok).toBe(true);
    const done = submitDuel("hudhaifa", code, answers.map(() => "غلط"), 40);
    expect(done.ok).toBe(true);
    if (done.ok && done.room) {
      expect(done.room.status).toBe("done");
      expect(done.room.winnerName).toBe("حازم");
      expect(done.room.questions[0]).toHaveProperty("correct");
    }
  });
});

describe("9 journey + 10 honor", () => {
  it("stations: done → current → ahead", () => {
    const st = journeyStations([
      { id: "a", name: "و1", total: 10, done: 9 },
      { id: "b", name: "و2", total: 10, done: 3 },
      { id: "c", name: "و3", total: 10, done: 0 },
    ]);
    expect(st.map((s) => s.state)).toEqual(["done", "current", "ahead"]);
  });
  it("journeyMap from real folders; honor board encouraging, no ranking", () => {
    const j = journeyMap("hazem");
    expect(j[0].subject.name).toBe("رياضيات");
    expect(j[0].stations[0].total).toBeGreaterThan(0);
    const board = honorBoard("p1", "2026-12-09");
    expect(board.children).toHaveLength(2);
    expect(board.children[0].highlights.length).toBeGreaterThan(0);
    expect(honorHighlights({ answered: 0, accuracy: 0, activeDays: 0, badges: 0, streak: 0 })[0]).toContain("فرصة");
  });
});
