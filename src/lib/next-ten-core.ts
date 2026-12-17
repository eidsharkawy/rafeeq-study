/**
 * Pure logic for the ten new Rafiq features (assistant, pronunciation,
 * math steps, store, seasons, schedule, push, duel, journey, honor board).
 * No app imports: everything here is unit-tested directly.
 */

// ---------------------------------------------------------------- assistant
const BLOCKED = [
  /عنواني|رقم (?:تليفون|هاتف|موبايل)|كلمة (?:السر|المرور)|باسورد|password/i,
  /انتحار|اقتل|قتل|سلاح|مخدرات|خمر|كحول/i,
  /صور(?:ة|ي)? (?:شخصية|خاصة)|ابعت صورتك|send (?:me )?(?:a )?(?:photo|picture)/i,
];
export function assistantSafetyCheck(question: string): { ok: boolean; reply?: string } {
  const q = String(question || "").trim();
  if (q.length < 2) return { ok: false, reply: "اكتب سؤالك عن الدرس وأنا أشرحهولك خطوة خطوة 🙂" };
  if (q.length > 500) return { ok: false, reply: "سؤالك طويل شوية، قصّره على الجزء اللي مش فاهمه بس." };
  if (BLOCKED.some((re) => re.test(q))) {
    return { ok: false, reply: "أنا هنا أساعدك في دروسك بس. اسألني عن أي جزء في الدرس مش فاهمه، ولو فيه حاجة مضايقاك كلّم بابا أو ماما." };
  }
  return { ok: true };
}

export interface AssistantAnswer { steps: string[]; check: { question: string; answer: string; hint: string }; source: "ai" | "lesson" }

export function buildAssistantPrompt(input: { childName: string; grade: string; lessonName: string; context: string; question: string }): string {
  return [
    `أنت «رفيق»، مساعد مذاكرة لطفل اسمه ${input.childName} (${input.grade}).`,
    `الدرس: ${input.lessonName}.`,
    `اشرح إجابة سؤال الطفل خطوة خطوة بلغة بسيطة مناسبة لعمره، مستخدماً فقط المعلومات الموجودة في محتوى الدرس التالي. ممنوع اختراع أي معلومة خارج المحتوى؛ لو السؤال مش متغطي في المحتوى قل بصراحة: «الجزء ده مش موجود في ملخص درسك» ووجّهه لجزء قريب موجود.`,
    `ممنوع طلب أو مناقشة أي بيانات شخصية، وممنوع أي محتوى غير مناسب للأطفال.`,
    `رجّع JSON فقط بالشكل: {"steps":["خطوة 1","خطوة 2","خطوة 3"],"check":{"question":"سؤال تأكيدي قصير من نفس المحتوى","answer":"الإجابة","hint":"تلميح"}}`,
    `\n--- محتوى الدرس ---\n${input.context.slice(0, 6000)}`,
    `\n--- سؤال الطفل ---\n${input.question}`,
  ].join("\n");
}

export function parseAssistantAnswer(raw: string | null | undefined): AssistantAnswer | null {
  if (!raw) return null;
  const m = String(raw).match(/\{[\s\S]*\}/);
  if (!m) return null;
  try {
    const j = JSON.parse(m[0]) as { steps?: unknown; check?: { question?: unknown; answer?: unknown; hint?: unknown } };
    const steps = (Array.isArray(j.steps) ? j.steps : []).map((s) => String(s).trim().slice(0, 400)).filter(Boolean).slice(0, 6);
    if (!steps.length) return null;
    return {
      steps,
      check: {
        question: String(j.check?.question || "فهمت الفكرة؟ جرّب تقولها بكلامك.").slice(0, 300),
        answer: String(j.check?.answer || "").slice(0, 200),
        hint: String(j.check?.hint || "").slice(0, 200),
      },
      source: "ai",
    };
  } catch { return null; }
}

/** Extractive fallback from the lesson's own stored material — never invents. */
export function lessonFallbackAnswer(input: { lessonName: string; lines: string[]; checkQuestion: string; checkAnswer: string }): AssistantAnswer {
  const lines = input.lines.map((l) => l.trim()).filter((l) => l.length > 8).slice(0, 4);
  return {
    steps: lines.length ? lines : [`افتح ملخص درس «${input.lessonName}» واقرأ أول جزء ببطء، وبعدين جرّب تحل سؤال واحد عليه.`],
    check: { question: input.checkQuestion || "إيه أهم فكرة في الدرس ده؟", answer: input.checkAnswer || "", hint: "بص على أول سطر في الملخص." },
    source: "lesson",
  };
}

// ------------------------------------------------------------- pronunciation
export function normalizeSpeech(s: string): string {
  return String(s || "").toLowerCase().replace(/[^a-z0-9\s']/g, " ").replace(/\s+/g, " ").trim();
}
function lev(a: string, b: string): number {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return dp[a.length][b.length];
}
const SOUND_TIPS: Array<[RegExp, string]> = [
  [/th/, "حرفا th: حط طرف لسانك بين سنانك وانفخ هوا خفيف."],
  [/sh/, "حرفا sh: صوت «ش» زي كلمة ship."],
  [/ch/, "حرفا ch: صوت «تش» زي كلمة chair."],
  [/ph/, "حرفا ph بيتنطقوا «ف»."],
  [/v/, "حرف v: سنانك اللي فوق على شفتك اللي تحت واهتز."],
  [/r/, "حرف r الإنجليزي أخف من «ر» العربي، من غير ما لسانك يلمس سقف بقك."],
  [/p/, "حرف p: انفخ هوا صغير وانت بتقوله، عكس b."],
];
export interface PronunciationResult {
  score: number; heard: string;
  words: Array<{ target: string; heard: string; ok: boolean }>;
  tips: string[]; verdict: string;
}
export function scorePronunciationText(target: string, heardRaw: string): PronunciationResult {
  const t = normalizeSpeech(target).split(" ").filter(Boolean);
  const h = normalizeSpeech(heardRaw).split(" ").filter(Boolean);
  const words = t.map((tw, i) => {
    const hw = h[i] || "";
    const ok = hw === tw || (tw.length > 3 && lev(tw, hw) <= 1);
    return { target: tw, heard: hw, ok };
  });
  const score = t.length ? Math.round((words.filter((w) => w.ok).length / t.length) * 100) : 0;
  const tips: string[] = [];
  for (const w of words.filter((w) => !w.ok)) {
    for (const [re, tip] of SOUND_TIPS) if (re.test(w.target) && !tips.includes(tip)) tips.push(tip);
    if (tips.length >= 3) break;
  }
  if (!tips.length && score < 100) tips.push("اسمع الكلمة من زرار السماعة وقولها ببطء مقطع مقطع.");
  return {
    score, heard: h.join(" "), words, tips: tips.slice(0, 3),
    verdict: score >= 90 ? "نطق ممتاز! 🌟" : score >= 60 ? "قريب جداً، جرّب مرة كمان 💪" : "اسمعها الأول وبعدين قولها ببطء 🎧",
  };
}

// -------------------------------------------------------------------- math
export interface MathStep { prompt: string; expected: number; hint: string; reveal: string }
export interface MathSolution { kind: string; title: string; steps: MathStep[]; finalAnswer: string; supported: true }
export type MathResult = MathSolution | { supported: false; reason: string };
export const MATH_SUPPORTED = [
  "جمع وطرح وضرب وقسمة وأقواس (مثال: ٣ × (٤ + ٥))",
  "كسور ونسب مئوية (مثال: 15% من 200)",
  "معادلة بسيطة فيها س (مثال: 2س + 3 = 11)",
  "مساحة ومحيط المستطيل والمربع والمثلث والدائرة",
  "المتوسط الحسابي لمجموعة أعداد",
];
const fmt = (n: number) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 10000) / 10000));
export function toLatinDigits(s: string): string {
  return String(s || "").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/٫/g, ".").replace(/٬/g, "");
}

type Tok = { t: "num"; v: number } | { t: "op"; v: string };
function tokenize(expr: string): Tok[] | null {
  const s = expr.replace(/×/g, "*").replace(/÷/g, "/").replace(/[xX]/g, "*").replace(/−/g, "-").replace(/\s+/g, "");
  if (!s || /[^0-9.+\-*/()^]/.test(s)) return null;
  const out: Tok[] = []; let i = 0;
  while (i < s.length) {
    if (/[0-9.]/.test(s[i])) {
      let j = i; while (j < s.length && /[0-9.]/.test(s[j])) j++;
      const v = Number(s.slice(i, j)); if (!Number.isFinite(v)) return null;
      out.push({ t: "num", v }); i = j;
    } else { out.push({ t: "op", v: s[i] }); i++; }
  }
  return out;
}
/** Evaluate with visible reduction steps (parentheses → powers → ×÷ → +−). */
export function solveArithmetic(exprRaw: string): MathResult {
  const expr = toLatinDigits(exprRaw).replace(/=/g, " ").trim();
  const toks0 = tokenize(expr);
  if (!toks0 || toks0.filter((t) => t.t === "num").length < 2) return { supported: false, reason: "اكتب عملية حسابية فيها رقمين على الأقل." };
  const steps: MathStep[] = [];
  const show = (ts: Tok[]) => ts.map((t) => (t.t === "num" ? fmt(t.v) : t.v === "*" ? "×" : t.v === "/" ? "÷" : t.v)).join(" ");
  let toks: Tok[] = toks0;
  const apply = (a: number, op: string, b: number): number | null =>
    op === "+" ? a + b : op === "-" ? a - b : op === "*" ? a * b : op === "/" ? (b === 0 ? null : a / b) : op === "^" ? Math.pow(a, b) : null;
  const opName: Record<string, string> = { "+": "اجمع", "-": "اطرح", "*": "اضرب", "/": "اقسم", "^": "احسب القوة" };
  for (let guard = 0; guard < 30 && toks.length > 1; guard++) {
    // unary minus at start / after '(' or operator
    let merged = false;
    for (let i = 0; i < toks.length - 1; i++) {
      const prev = toks[i - 1];
      if (toks[i].t === "op" && (toks[i] as { v: string }).v === "-" && toks[i + 1].t === "num" &&
        (!prev || (prev.t === "op" && prev.v !== ")"))) {
        toks = [...toks.slice(0, i), { t: "num", v: -(toks[i + 1] as { v: number }).v }, ...toks.slice(i + 2)];
        merged = true; break;
      }
    }
    if (merged) continue;
    // innermost parentheses containing a single number
    const close = toks.findIndex((t) => t.t === "op" && t.v === ")");
    if (close >= 0) {
      let open = -1; for (let i = close - 1; i >= 0; i--) if (toks[i].t === "op" && toks[i].v === "(") { open = i; break; }
      if (open < 0) return { supported: false, reason: "الأقواس مش مظبوطة." };
      const inner = toks.slice(open + 1, close);
      if (inner.length === 1 && inner[0].t === "num") {
        toks = [...toks.slice(0, open), inner[0], ...toks.slice(close + 1)]; continue;
      }
      // reduce inside parens first: mark range
      const sub = reduceOnce(inner, steps, show, apply, opName);
      if (!sub) return { supported: false, reason: "مش قادر أفهم العملية دي." };
      toks = [...toks.slice(0, open), ...sub, ...toks.slice(close + 1)]; continue;
    }
    if (toks.some((t) => t.t === "op" && t.v === "(")) return { supported: false, reason: "الأقواس مش مظبوطة." };
    const next = reduceOnce(toks, steps, show, apply, opName);
    if (!next) return { supported: false, reason: "مش قادر أفهم العملية دي — راجع العلامات." };
    toks = next;
  }
  if (toks.length !== 1 || toks[0].t !== "num") return { supported: false, reason: "مش قادر أفهم العملية دي." };
  const value = (toks[0] as { v: number }).v;
  if (!steps.length) steps.push({ prompt: `احسب: ${show(toks0)}`, expected: value, hint: "ركّز في ترتيب العمليات.", reveal: fmt(value) });
  return { supported: true, kind: "arithmetic", title: `احسب: ${show(toks0)}`, steps, finalAnswer: fmt(value) };
}
function reduceOnce(toks: Tok[], steps: MathStep[], show: (t: Tok[]) => string,
  apply: (a: number, op: string, b: number) => number | null, opName: Record<string, string>): Tok[] | null {
  const order = [["^"], ["*", "/"], ["+", "-"]];
  for (const ops of order) {
    for (let i = 1; i < toks.length - 1; i++) {
      const mid = toks[i];
      if (mid.t !== "op" || !ops.includes(mid.v)) continue;
      const a = toks[i - 1], b = toks[i + 1];
      if (a.t !== "num" || b.t !== "num") continue;
      const v = apply(a.v, mid.v, b.v);
      if (v === null || !Number.isFinite(v)) return null;
      steps.push({
        prompt: `${opName[mid.v]}: ${fmt(a.v)} ${mid.v === "*" ? "×" : mid.v === "/" ? "÷" : mid.v} ${fmt(b.v)} = ؟`,
        expected: Math.round(v * 10000) / 10000,
        hint: mid.v === "*" || mid.v === "/" ? "الضرب والقسمة قبل الجمع والطرح." : "اشتغل من الشمال لليمين.",
        reveal: `${fmt(a.v)} ${mid.v === "*" ? "×" : mid.v === "/" ? "÷" : mid.v} ${fmt(b.v)} = ${fmt(v)}`,
      });
      return [...toks.slice(0, i - 1), { t: "num", v }, ...toks.slice(i + 2)];
    }
  }
  return null;
}

export function solveMathProblem(raw: string): MathResult {
  const text = toLatinDigits(String(raw || "")).trim();
  if (!text) return { supported: false, reason: "اكتب المسألة الأول." };
  const nums = (text.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
  // percent: 15% من 200 / 15% of 200
  const pct = text.match(/(\d+(?:\.\d+)?)\s*%\s*(?:من|of)\s*(\d+(?:\.\d+)?)/i);
  if (pct) {
    const p = Number(pct[1]), base = Number(pct[2]);
    const part = (p / 100) * base;
    return { supported: true, kind: "percent", title: `${fmt(p)}% من ${fmt(base)}`, finalAnswer: fmt(part), steps: [
      { prompt: `حوّل النسبة لكسر عشري: ${fmt(p)}% ÷ 100 = ؟`, expected: p / 100, hint: "اقسم على 100.", reveal: `${fmt(p)}% = ${fmt(p / 100)}` },
      { prompt: `اضرب: ${fmt(p / 100)} × ${fmt(base)} = ؟`, expected: Math.round(part * 10000) / 10000, hint: "النسبة من العدد = النسبة العشرية × العدد.", reveal: `${fmt(p)}% من ${fmt(base)} = ${fmt(part)}` },
    ]};
  }
  // linear equation ax + b = c  (x or س)
  const eq = text.replace(/\s+/g, "").match(/^(-?\d+(?:\.\d+)?)?[xXس]([+-]\d+(?:\.\d+)?)?=(-?\d+(?:\.\d+)?)$/);
  if (eq) {
    const a = eq[1] === undefined || eq[1] === "" ? 1 : eq[1] === "-" ? -1 : Number(eq[1]);
    const b = eq[2] ? Number(eq[2]) : 0, c = Number(eq[3]);
    if (a === 0) return { supported: false, reason: "معامل س صفر، دي مش معادلة." };
    const steps: MathStep[] = [];
    if (b !== 0) steps.push({ prompt: `انقل ${fmt(b)} للطرف التاني بعكس الإشارة: ${fmt(c)} ${b > 0 ? "−" : "+"} ${fmt(Math.abs(b))} = ؟`, expected: c - b, hint: "اللي يعدّي علامة = يغيّر إشارته.", reveal: `${fmt(a)}س = ${fmt(c - b)}` });
    steps.push({ prompt: `اقسم الطرفين على ${fmt(a)}: ${fmt(c - b)} ÷ ${fmt(a)} = ؟`, expected: Math.round(((c - b) / a) * 10000) / 10000, hint: "عشان س تبقى لوحدها.", reveal: `س = ${fmt((c - b) / a)}` });
    return { supported: true, kind: "equation", title: text, steps, finalAnswer: `س = ${fmt((c - b) / a)}` };
  }
  // geometry
  const geo = (kind: string, title: string, steps: MathStep[], ans: number): MathSolution =>
    ({ supported: true, kind, title, steps, finalAnswer: fmt(ans) });
  if (/مستطيل|rectangle/i.test(text) && nums.length >= 2) {
    const [l, w] = nums;
    if (/محيط|perimeter/i.test(text)) return geo("geometry", `محيط مستطيل ${fmt(l)} × ${fmt(w)}`, [
      { prompt: `اجمع الطول والعرض: ${fmt(l)} + ${fmt(w)} = ؟`, expected: l + w, hint: "المحيط = 2 × (الطول + العرض).", reveal: `${fmt(l + w)}` },
      { prompt: `اضرب في 2: 2 × ${fmt(l + w)} = ؟`, expected: 2 * (l + w), hint: "لأن فيه طولين وعرضين.", reveal: `المحيط = ${fmt(2 * (l + w))}` }], 2 * (l + w));
    return geo("geometry", `مساحة مستطيل ${fmt(l)} × ${fmt(w)}`, [
      { prompt: `المساحة = الطول × العرض: ${fmt(l)} × ${fmt(w)} = ؟`, expected: l * w, hint: "اضرب الرقمين.", reveal: `المساحة = ${fmt(l * w)}` }], l * w);
  }
  if (/مربع|square/i.test(text) && nums.length >= 1) {
    const s = nums[0];
    if (/محيط|perimeter/i.test(text)) return geo("geometry", `محيط مربع ضلعه ${fmt(s)}`, [
      { prompt: `المحيط = 4 × الضلع: 4 × ${fmt(s)} = ؟`, expected: 4 * s, hint: "المربع 4 أضلاع متساوية.", reveal: `المحيط = ${fmt(4 * s)}` }], 4 * s);
    return geo("geometry", `مساحة مربع ضلعه ${fmt(s)}`, [
      { prompt: `المساحة = الضلع × نفسه: ${fmt(s)} × ${fmt(s)} = ؟`, expected: s * s, hint: "اضرب الضلع في نفسه.", reveal: `المساحة = ${fmt(s * s)}` }], s * s);
  }
  if (/مثلث|triangle/i.test(text) && nums.length >= 2) {
    const [base, h] = nums;
    return geo("geometry", `مساحة مثلث قاعدته ${fmt(base)} وارتفاعه ${fmt(h)}`, [
      { prompt: `اضرب القاعدة في الارتفاع: ${fmt(base)} × ${fmt(h)} = ؟`, expected: base * h, hint: "المساحة = ½ × القاعدة × الارتفاع.", reveal: `${fmt(base * h)}` },
      { prompt: `اقسم على 2: ${fmt(base * h)} ÷ 2 = ؟`, expected: (base * h) / 2, hint: "لأن المثلث نص مستطيل.", reveal: `المساحة = ${fmt((base * h) / 2)}` }], (base * h) / 2);
  }
  if (/دائر|دائرة|circle/i.test(text) && nums.length >= 1) {
    const r = nums[0], pi = 3.14;
    if (/محيط|circumference/i.test(text)) return geo("geometry", `محيط دائرة نصف قطرها ${fmt(r)}`, [
      { prompt: `المحيط = 2 × 3.14 × ${fmt(r)}، الأول: 2 × 3.14 = ؟`, expected: 6.28, hint: "π ≈ 3.14", reveal: "6.28" },
      { prompt: `اضرب: 6.28 × ${fmt(r)} = ؟`, expected: Math.round(6.28 * r * 100) / 100, hint: "كمّل الضرب.", reveal: `المحيط ≈ ${fmt(2 * pi * r)}` }], Math.round(2 * pi * r * 100) / 100);
    return geo("geometry", `مساحة دائرة نصف قطرها ${fmt(r)}`, [
      { prompt: `ربّع نصف القطر: ${fmt(r)} × ${fmt(r)} = ؟`, expected: r * r, hint: "المساحة = π × نق²", reveal: `${fmt(r * r)}` },
      { prompt: `اضرب في 3.14: ${fmt(r * r)} × 3.14 = ؟`, expected: Math.round(r * r * pi * 100) / 100, hint: "π ≈ 3.14", reveal: `المساحة ≈ ${fmt(r * r * pi)}` }], Math.round(r * r * pi * 100) / 100);
  }
  if (/متوسط|average|mean/i.test(text) && nums.length >= 2) {
    const sum = nums.reduce((a, b) => a + b, 0);
    return { supported: true, kind: "average", title: `متوسط: ${nums.map(fmt).join("، ")}`, finalAnswer: fmt(sum / nums.length), steps: [
      { prompt: `اجمع الأعداد: ${nums.map(fmt).join(" + ")} = ؟`, expected: sum, hint: "اجمعهم واحد واحد.", reveal: `المجموع = ${fmt(sum)}` },
      { prompt: `اقسم على عددهم (${nums.length}): ${fmt(sum)} ÷ ${nums.length} = ؟`, expected: Math.round((sum / nums.length) * 10000) / 10000, hint: "المتوسط = المجموع ÷ العدد.", reveal: `المتوسط = ${fmt(sum / nums.length)}` } ] };
  }
  if (/^[\d\s.+\-*/xX×÷()^=]+$/.test(text)) return solveArithmetic(text);
  return { supported: false, reason: "النوع ده لسه مش مدعوم. المدعوم دلوقتي: " + MATH_SUPPORTED.join("؛ ") };
}
export function checkMathStep(expected: number, givenRaw: string): boolean {
  const given = Number(toLatinDigits(String(givenRaw || "")).replace(/[^0-9.\-]/g, ""));
  return Number.isFinite(given) && Math.abs(given - expected) < 0.011;
}

// ------------------------------------------------------------------- store
export interface StoreItem { id: string; name: string; emoji: string; price: number; slot: "hat" | "glasses" | "outfit" | "theme"; color?: string }
export const STORE_ITEMS: StoreItem[] = [
  { id: "hat-cap", name: "كاب رياضي", emoji: "🧢", price: 30, slot: "hat" },
  { id: "hat-crown", name: "تاج الملك", emoji: "👑", price: 120, slot: "hat" },
  { id: "hat-grad", name: "قبعة التخرج", emoji: "🎓", price: 80, slot: "hat" },
  { id: "hat-party", name: "قبعة حفلة", emoji: "🥳", price: 40, slot: "hat" },
  { id: "glasses-cool", name: "نضارة شمس", emoji: "🕶️", price: 50, slot: "glasses" },
  { id: "glasses-star", name: "نضارة نجوم", emoji: "🤩", price: 70, slot: "glasses" },
  { id: "outfit-rocket", name: "بدلة رائد الفضاء", emoji: "🧑‍🚀", price: 100, slot: "outfit" },
  { id: "outfit-ball", name: "تيشيرت الكورة", emoji: "⚽", price: 60, slot: "outfit" },
  { id: "outfit-palette", name: "تيشيرت الفنان", emoji: "🎨", price: 60, slot: "outfit" },
  { id: "theme-ocean", name: "لون المحيط", emoji: "🌊", price: 45, slot: "theme", color: "#2457A7" },
  { id: "theme-forest", name: "لون الغابة", emoji: "🌲", price: 45, slot: "theme", color: "#146B5E" },
  { id: "theme-sunset", name: "لون الغروب", emoji: "🌅", price: 45, slot: "theme", color: "#C44A20" },
  { id: "theme-grape", name: "لون العنب", emoji: "🍇", price: 45, slot: "theme", color: "#7A4FB5" },
];
/** Coins are separate from XP: every 10 XP earned mints 1 coin; spending never touches XP/stars. */
export function coinBalance(xpTotal: number, spent: number): { minted: number; balance: number } {
  const minted = Math.floor(Math.max(0, xpTotal) / 10);
  return { minted, balance: Math.max(0, minted - Math.max(0, spent)) };
}

// ----------------------------------------------------------------- seasons
export function seasonKey(day: string): string { return day.slice(0, 7); } // YYYY-MM
export const SEASON_NAMES: Record<string, string> = {
  "01": "بطولة بداية السنة ❄️", "02": "بطولة الأبطال 🏆", "03": "بطولة الربيع 🌸",
  "04": "بطولة النجوم ⭐", "05": "بطولة التحدي 🔥", "06": "بطولة الصيف ☀️",
  "07": "بطولة الإجازة 🏖️", "08": "بطولة الاستعداد 🎒", "09": "بطولة العودة للمدرسة 📚",
  "10": "بطولة الخريف 🍂", "11": "بطولة الأذكياء 🧠", "12": "بطولة نهاية السنة 🎉",
};
export interface SeasonStats { answered: number; correct: number; activeDays: number; sets: number }
export interface SeasonMission { id: string; label: string; target: number; value: number; done: boolean }
export function seasonMissions(stats: SeasonStats, dailyGoalQuestions: number): SeasonMission[] {
  const goal = Math.max(5, dailyGoalQuestions || 25);
  const acc = stats.answered > 0 ? Math.round((stats.correct / stats.answered) * 100) : 0;
  const mk = (id: string, label: string, target: number, value: number): SeasonMission =>
    ({ id, label, target, value, done: value >= target });
  return [
    mk("days", "ذاكر في 12 يوم مختلف (الجمعة إجازة)", 12, stats.activeDays),
    mk("answered", `جاوب ${goal * 10} سؤال (هدفك اليومي × 10)`, goal * 10, stats.answered),
    mk("sets", "خلّص 20 مجموعة تدريب", 20, stats.sets),
    mk("accuracy", "حافظ على دقة 70% على الأقل", 70, stats.answered >= 50 ? acc : 0),
  ];
}
/** Age-fair points: progress relative to the child's own daily goal. */
export function seasonPoints(stats: SeasonStats, dailyGoalQuestions: number): number {
  const goal = Math.max(5, dailyGoalQuestions || 25);
  const acc = stats.answered > 0 ? stats.correct / stats.answered : 0;
  return Math.round((stats.answered / goal) * 10 + stats.activeDays * 15 + acc * 100);
}

// ---------------------------------------------------------------- schedule
export const WEEKDAYS_AR = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
export interface ScheduleBlock { id: string; weekday: number; title: string; kind: "school" | "tutor" | "other"; start: string; end: string }
export function validateScheduleBlock(b: Partial<ScheduleBlock>): string | null {
  if (!b.title?.trim()) return "اكتب اسم الموعد";
  if (b.weekday === undefined || b.weekday < 0 || b.weekday > 6) return "اختار اليوم";
  const ok = (t?: string) => !!t && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
  if (!ok(b.start) || !ok(b.end)) return "الوقت بصيغة ساعة:دقيقة";
  if (b.start! >= b.end!) return "وقت النهاية لازم يكون بعد البداية";
  return null;
}
const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const toTime = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
/** Free study windows between 13:00 and 21:00 around today's blocks (Friday = rest). */
export function studyWindows(blocks: ScheduleBlock[], weekday: number): Array<{ start: string; end: string; label: string }> {
  if (weekday === 5) return [];
  const busy = blocks.filter((b) => b.weekday === weekday)
    .map((b) => [toMin(b.start), toMin(b.end)] as [number, number]).sort((a, b) => a[0] - b[0]);
  const out: Array<{ start: string; end: string; label: string }> = [];
  let cur = 13 * 60; const limit = 21 * 60;
  for (const [s, e] of busy) {
    if (s > cur && Math.min(s, limit) - cur >= 30) out.push({ start: toTime(cur), end: toTime(Math.min(s, limit)), label: "وقت مذاكرة مناسب" });
    cur = Math.max(cur, e);
    if (cur >= limit) break;
  }
  if (limit - cur >= 30) out.push({ start: toTime(cur), end: toTime(limit), label: "وقت مذاكرة مناسب" });
  return out.slice(0, 3);
}

// ------------------------------------------------------------------ journey
export interface JourneyUnit { id: string; name: string; total: number; done: number }
export function journeyStations(units: JourneyUnit[]) {
  let currentFound = false;
  return units.map((u) => {
    const pct = u.total > 0 ? Math.min(100, Math.round((u.done / u.total) * 100)) : 0;
    const state = pct >= 80 ? "done" : !currentFound ? "current" : "ahead";
    if (state === "current") currentFound = true;
    return { ...u, pct, state: state as "done" | "current" | "ahead" };
  });
}

// --------------------------------------------------------------------- duel
export function duelCode(rand: () => number = Math.random): string {
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  return Array.from({ length: 6 }, () => chars[Math.floor(rand() * chars.length)]).join("");
}
export function duelWinner(a: { score: number; seconds: number } | null, b: { score: number; seconds: number } | null): "a" | "b" | "tie" | null {
  if (!a || !b) return null;
  if (a.score !== b.score) return a.score > b.score ? "a" : "b";
  if (a.seconds !== b.seconds) return a.seconds < b.seconds ? "a" : "b";
  return "tie";
}

// -------------------------------------------------------------------- honor
export type HonorHighlightKind =
  | "answered"
  | "accuracy"
  | "growth"
  | "days"
  | "badges"
  | "streak"
  | "fresh";

export interface HonorHighlightItem {
  kind: HonorHighlightKind;
  text: string;
}

export function honorHighlightItems(input: {
  answered: number;
  accuracy: number;
  activeDays: number;
  badges: number;
  streak: number;
  female?: boolean;
}): HonorHighlightItem[] {
  const f = !!input.female;
  const out: HonorHighlightItem[] = [];
  if (input.answered > 0) out.push({ kind: "answered", text: `${f ? "جاوبت" : "جاوب"} على ${input.answered} سؤال الأسبوع ده` });
  if (input.accuracy >= 80 && input.answered >= 20) out.push({ kind: "accuracy", text: `دقة رائعة ${input.accuracy}%` });
  else if (input.answered > 0) out.push({ kind: "growth", text: f ? "بتتدرّب وبتتحسّن كل يوم" : "بيتدرّب وبيتحسّن كل يوم" });
  if (input.activeDays >= 4) out.push({ kind: "days", text: `${f ? "ذاكرت" : "ذاكر"} في ${input.activeDays} أيام — انتظام جميل` });
  if (input.badges > 0) out.push({ kind: "badges", text: `${f ? "كسبت" : "كسب"} ${input.badges} شارة جديدة` });
  if (input.streak >= 3) out.push({ kind: "streak", text: `سلسلة مذاكرة ${input.streak} أيام` });
  if (!out.length) out.push({ kind: "fresh", text: "أسبوع جديد وفرصة جديدة للانطلاق" });
  return out;
}

export function honorHighlights(input: { answered: number; accuracy: number; activeDays: number; badges: number; streak: number; female?: boolean }): string[] {
  return honorHighlightItems(input).map((item) => item.text);
}

export function honorHighlightKind(text: string): HonorHighlightKind {
  if (text.includes("سؤال")) return "answered";
  if (text.includes("دقة")) return "accuracy";
  if (text.includes("بيتحسّن") || text.includes("بتتحسّن")) return "growth";
  if (text.includes("انتظام") || text.includes("ذاكر في") || text.includes("ذاكرت في")) return "days";
  if (text.includes("شارة")) return "badges";
  if (text.includes("سلسلة")) return "streak";
  return "fresh";
}

// --------------------------------------------------------------------- push
export function isValidPushSubscription(s: unknown): s is { endpoint: string; keys: { p256dh: string; auth: string } } {
  const v = s as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | null;
  return !!v && typeof v.endpoint === "string" && /^https:\/\//.test(v.endpoint) &&
    typeof v.keys?.p256dh === "string" && v.keys.p256dh.length > 20 &&
    typeof v.keys?.auth === "string" && v.keys.auth.length > 10;
}
export function urlBase64ToUint8Array(base64: string): Uint8Array {
  const pad = "=".repeat((4 - (base64.length % 4)) % 4);
  const b64 = (base64 + pad).replace(/-/g, "+").replace(/_/g, "/");
  const raw = typeof atob === "function" ? atob(b64) : Buffer.from(b64, "base64").toString("binary");
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}
