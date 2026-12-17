/**
 * Pure logic for the ten «wow» Rafiq features (voice buddy, full exam
 * simulator, Rafiq adventure, live family challenge, virtual lab, smart
 * mistake bank, treasure-map review, mini tutor, bedtime word story,
 * voice honor board). No app imports: everything here is unit-tested.
 */

// ------------------------------------------------------------------ shared
export function seedRand(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) { h ^= seed.charCodeAt(i); h = Math.imul(h, 16777619); }
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822519);
    h ^= h >>> 13;
    return ((h >>> 0) % 100000) / 100000;
  };
}
export function shuffleSeeded<T>(list: readonly T[], seed: string): T[] {
  const rand = seedRand(seed);
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
export interface WowQuestion {
  id: string;
  prompt: string;
  options: string[];
  subject_name?: string;
  lesson_name?: string;
  unit_id?: string;
  unit_name?: string;
}

// ------------------------------------------------- 6 smart mistake bank
export interface BankVariant {
  prompt: string;
  options: string[];
  correct_answer: string;
  kind: "numbers" | "sibling" | "retry";
  note: string;
}
const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";
export function toLatinDigits(s: string): string {
  return s.replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)));
}
/**
 * A genuinely new arithmetic question with different numbers, recomputed
 * from scratch (never a blind number swap): only when the prompt is a plain
 * «a op b» and every option is numeric. Returns null otherwise so the caller
 * falls back to a sibling question from the same lesson — no invented facts.
 */
export function arithmeticVariant(
  prompt: string, options: string[], correctAnswer: string, seed: string
): BankVariant | null {
  const p = toLatinDigits(prompt);
  const m = p.match(/(-?\d+(?:\.\d+)?)\s*([+\-×xX*÷/])\s*(-?\d+(?:\.\d+)?)/);
  if (!m) return null;
  const numeric = (s: string) => /^-?\d+(?:\.\d+)?$/.test(toLatinDigits(s).trim());
  if (!options.length || !options.every(numeric) || !numeric(correctAnswer)) return null;
  const op = m[2] === "x" || m[2] === "X" || m[2] === "*" ? "×" : m[2] === "/" ? "÷" : m[2];
  const rand = seedRand(seed);
  const ri = (min: number, max: number) => min + Math.floor(rand() * (max - min + 1));
  let a = 0, b = 0, ans = 0;
  if (op === "+") { a = ri(3, 89); b = ri(3, 89); ans = a + b; }
  else if (op === "-") { a = ri(15, 99); b = ri(3, a - 2); ans = a - b; }
  else if (op === "×") { a = ri(3, 12); b = ri(3, 12); ans = a * b; }
  else { b = ri(3, 12); ans = ri(3, 12); a = b * ans; }
  const distractors = [...new Set([ans + 1, ans - 1, ans + 2, ans + 10, Math.max(0, ans - 2)])]
    .filter((n) => n !== ans).slice(0, 3);
  const opts = shuffleSeeded([ans, ...distractors].map(String), seed + ":opts");
  const newPrompt = p.replace(m[0], `${a} ${op} ${b}`);
  if (newPrompt === p) return null;
  return {
    prompt: newPrompt, options: opts, correct_answer: String(ans), kind: "numbers",
    note: "نفس الفكرة اللي غلطت فيها، بأرقام جديدة",
  };
}
/** Mastery in the smart bank: 3 correct variants in a row = mastered. */
export const BANK_MASTERY_STREAK = 3;
export function bankMastered(streak: number): boolean { return streak >= BANK_MASTERY_STREAK; }

// ------------------------------------------------------- 3 adventure story
export interface AdventureChapter {
  title: string;
  scene: string;
  choices: Array<{ label: string; outcome: string }>;
}
export const ADVENTURE_CHAPTERS: AdventureChapter[] = [
  { title: "باب الغابة المضيئة", scene: "وصلت مع رفيق لباب كبير في الغابة المضيئة، وعليه قفل على شكل نجمة. الباب بيقول: «اللي يجاوب صح يفتح الباب!»",
    choices: [
      { label: "ادخل من الباب الكبير", outcome: "الباب اتفتح على ممر مليان فوانيس ملونة!" },
      { label: "امشِ جنب النهر الصغير", outcome: "النهر ودّاك لضفة فيها مركب ورقية مستنياك!" },
    ] },
  { title: "جسر الألغاز", scene: "قدامك جسر خشب فوق وادي، وكل لوح في الجسر مستني إجابة صح عشان يثبت مكانه.",
    choices: [
      { label: "عدّي الجسر على طول", outcome: "عدّيت الجسر ورفيق بيصفق لك من الناحية التانية!" },
      { label: "انزل تحت الجسر تدور على كنز", outcome: "لقيت صندوق صغير فيه خريطة لجزيرة الكنز!" },
    ] },
  { title: "برج الساعة القديم", scene: "برج الساعة القديم واقف من زمان، وعقاربه نايمة. كل إجابة صح بتصحّي عقرب.",
    choices: [
      { label: "اطلع سلم البرج", outcome: "من فوق البرج شفت مدينة النجوم كلها بتلمع!" },
      { label: "ادخل غرفة التروس", outcome: "التروس اشتغلت والساعة دقّت دقة فرح!" },
    ] },
  { title: "سفينة السحاب", scene: "سفينة سحاب نزلت قدامك، والقبطان رفيق بيقول: «تذكرة الركوب إجابة صح!»",
    choices: [
      { label: "اركب السفينة وطير", outcome: "طارت بيك السفينة فوق البحار والجبال!" },
      { label: "اسأل القبطان عن الطريق", outcome: "القبطان رسم لك طريق مختصر لجزيرة الكنز!" },
    ] },
  { title: "كهف البلورات", scene: "كهف البلورات بيبرق في الضلمة، وكل بلورة بتنوّر لما تجاوب صح.",
    choices: [
      { label: "امشِ ورا البلورة الزرقا", outcome: "البلورة الزرقا ودّتك لقاعة الكنز الكبيرة!" },
      { label: "امشِ ورا البلورة الدهبي", outcome: "البلورة الدهبي فتحت باب سري مليان نجوم!" },
    ] },
  { title: "قمة جبل النجوم", scene: "وصلت لقمة جبل النجوم! آخر باب قدامك، ووراه كنز المغامرة. إجابة أخيرة وتكسب!",
    choices: [
      { label: "افتح صندوق الكنز", outcome: "الكنز طلع تاج بطل المغامرة وشهادة باسمك!" },
      { label: "شارك الكنز مع أصحابك", outcome: "شاركت الكنز وبقيت بطل العيلة كلها!" },
    ] },
];
export function adventureChapter(index: number): AdventureChapter {
  return ADVENTURE_CHAPTERS[Math.max(0, Math.min(ADVENTURE_CHAPTERS.length - 1, index))];
}

// ------------------------------------------------------ 7 treasure map
export interface TreasureIsland {
  unit_id: string; unit_name: string; subject_name: string;
  total: number; keys: number; done: boolean;
}
export function treasureProgress(islands: TreasureIsland[]): { keys: number; total: number; pct: number; treasureReached: boolean } {
  const total = islands.reduce((s, i) => s + i.total, 0);
  const keys = islands.reduce((s, i) => s + Math.min(i.keys, i.total), 0);
  return {
    keys, total,
    pct: total ? Math.round((keys / total) * 100) : 0,
    treasureReached: total > 0 && keys >= total,
  };
}

// ---------------------------------------------------------- 5 virtual lab
export interface LabExperiment {
  id: "volcano" | "circuit" | "plant";
  title: string;
  goal: string;
  steps: string[];
  observe: string;
  pre: { prompt: string; options: string[]; correct: string };
  post: { prompt: string; options: string[]; correct: string };
  safety: string;
}
export const LAB_EXPERIMENTS: LabExperiment[] = [
  {
    id: "volcano", title: "بركان بيفيض",
    goal: "نشوف إزاي الغاز يقدر يزق السائل لفوق زي البركان الحقيقي.",
    steps: ["حط الخل في الكوباية اللي على شكل بركان.", "زوّد نقطة لون أحمر عشان نشوف الحمم.", "ضيف بيكربونات الصوديوم مرة واحدة وابتعد خطوة.", "لاحظ الفوران: فقاعات الغاز بتزق السائل لفوق."],
    observe: "الخل + بيكربونات الصوديوم بيطلّعوا غاز ثاني أكسيد الكربون، والغاز بيتمدد ويزق السائل بره البركان.",
    pre: { prompt: "تتوقع إيه يحصل لما نخلط الخل ببيكربونات الصوديوم؟",
      options: ["هيطلع فقاعات غاز ويفور", "هيتجمد ويبقى تلج", "مش هيحصل حاجة خالص"], correct: "هيطلع فقاعات غاز ويفور" },
    post: { prompt: "الغاز اللي طلع في تجربة البركان اسمه إيه؟",
      options: ["ثاني أكسيد الكربون", "الأكسجين", "الهيدروجين"], correct: "ثاني أكسيد الكربون" },
    safety: "تجربة آمنة في المعمل الافتراضي. في الحقيقة جرّبها بس مع حد كبير وبره البيت.",
  },
  {
    id: "circuit", title: "دائرة كهربا بتنوّر",
    goal: "نوصل بطارية وسلك ولمبة في دائرة مقفولة عشان اللمبة تنوّر.",
    steps: ["حط البطارية على الترابيزة.", "وصّل سلك من طرف البطارية للمبة.", "وصّل سلك تاني من اللمبة للطرف التاني للبطارية.", "اقفل المفتاح ولاحظ اللمبة."],
    observe: "الكهربا بتمشي في طريق مقفول (دائرة كاملة) من البطارية للمبة وترجع، فاللمبة تنوّر. لو الطريق اتقطع، اللمبة تطفي.",
    pre: { prompt: "عشان اللمبة تنوّر، الدائرة لازم تكون…؟",
      options: ["مقفولة وكاملة", "مفتوحة ومقطوعة", "من غير بطارية"], correct: "مقفولة وكاملة" },
    post: { prompt: "لو شلنا سلك من الدائرة، اللمبة هتعمل إيه؟",
      options: ["هتطفي عشان الدائرة اتفتحت", "هتنوّر أقوى", "هتفضل منوّرة زي ما هي"], correct: "هتطفي عشان الدائرة اتفتحت" },
    safety: "بنستخدم بطارية صغيرة بس في المعمل الافتراضي. ممنوع تجرب كهربا الحائط أبداً.",
  },
  {
    id: "plant", title: "نبتة بتكبر",
    goal: "نزرع بذرة ونشوف هي محتاجة إيه عشان تكبر: مية ونور وهوا.",
    steps: ["حط البذرة في تربة رطبة.", "اسقيها مية كل يوم شوية صغيرين.", "حطها جنب شباك فيه نور شمس.", "لاحظ الجذر بينزل لتحت والساق بيطلع لفوق."],
    observe: "النبتة بتصنع أكلها بنفسها من نور الشمس والمية والهوا (البناء الضوئي)، وعشان كده بتكبر وتخضر.",
    pre: { prompt: "البذرة محتاجة إيه عشان تبدأ تكبر؟",
      options: ["مية ونور وهوا", "ضلمة تامة من غير مية", "تلج وبرد شديد"], correct: "مية ونور وهوا" },
    post: { prompt: "النبتة بتصنع أكلها من نور الشمس في عملية اسمها…؟",
      options: ["البناء الضوئي", "التبخر", "الذوبان"], correct: "البناء الضوئي" },
    safety: "تجربة آمنة تماماً. اغسل إيدك بعد ما تمسك التربة.",
  },
];
export function labExperiment(id: string): LabExperiment | null {
  return LAB_EXPERIMENTS.find((e) => e.id === id) || null;
}

// ---------------------------------------------------------- 8 mini tutor
export interface TutorSubjectStat { subject_id: string; subject_name: string; accuracy: number; attempted: number }
export interface TutorTask {
  kind: "mistakes" | "weak-subject" | "words" | "review" | "challenge";
  title: string; minutes: number; href: string; reason: string;
}
export interface TutorPlan {
  totalMinutes: number;
  load: "light" | "normal" | "challenge";
  loadNote: string;
  tasks: TutorTask[];
}
/**
 * Daily adaptive plan: yesterday's accuracy sets the load (struggling →
 * lighter + more review; flying → a challenge task), weakest subject and
 * open mistakes/weak words fill the minutes. Friday is always rest.
 */
export function buildTutorPlan(input: {
  isFriday: boolean;
  yesterdayAccuracy: number | null;
  subjects: TutorSubjectStat[];
  openMistakes: number;
  weakWords: number;
  dueReview: number;
  minutes: number;
  focusSubjectId?: string;
}): TutorPlan {
  const minutes = Math.max(10, Math.min(90, Math.round(input.minutes) || 30));
  if (input.isFriday) {
    return { totalMinutes: 0, load: "light", loadNote: "الجمعة إجازة 🌴 مفيش خطة النهارده", tasks: [] };
  }
  const acc = input.yesterdayAccuracy;
  const load: TutorPlan["load"] = acc !== null && acc < 60 ? "light" : acc !== null && acc >= 85 ? "challenge" : "normal";
  const loadNote = load === "light"
    ? "امبارح كان صعب شوية، فالنهارده خفيف ومراجعة أكتر عشان تثبت"
    : load === "challenge"
      ? "امبارح كنت طاير! النهارده فيه تحدي زيادة على قد مستواك"
      : "خطة متوازنة على قد وقتك النهارده";
  const budget = load === "light" ? Math.round(minutes * 0.7) : minutes;
  const tasks: TutorTask[] = [];
  const add = (t: TutorTask) => { if (t.minutes > 0) tasks.push(t); };
  const weakest = [...input.subjects].filter((s) => s.attempted > 0)
    .sort((a, b) => a.accuracy - b.accuracy)[0];
  const focus = input.focusSubjectId
    ? input.subjects.find((s) => s.subject_id === input.focusSubjectId)
    : undefined;
  const mainSubject = focus || weakest;
  if (input.openMistakes > 0) {
    add({ kind: "mistakes", title: `بنك الأخطاء الذكي (${Math.min(8, input.openMistakes)} أسئلة شبه اللي غلطت فيها)`,
      minutes: Math.round(budget * 0.35), href: "/smart-bank",
      reason: `عندك ${input.openMistakes} غلطة لسه مفتوحة في دفتر الأخطاء` });
  }
  if (mainSubject) {
    add({ kind: "weak-subject", title: `تدريب ${mainSubject.subject_name}`,
      minutes: Math.round(budget * 0.35), href: `/folder/${mainSubject.subject_id}`,
      reason: focus ? "ولي الأمر اختار المادة دي تركيز النهارده"
        : `دي أضعف مادة عندك دلوقتي (${mainSubject.accuracy}%)` });
  }
  if (input.weakWords > 0) {
    add({ kind: "words", title: `كلمات صعبة (${Math.min(10, input.weakWords)} كلمات)`,
      minutes: Math.round(budget * 0.2), href: "/weak-words",
      reason: "كلمات لسه بتتلخبط فيها" });
  }
  if (input.dueReview > 0) {
    add({ kind: "review", title: `مراجعة مستحقة (${input.dueReview})`,
      minutes: Math.round(budget * 0.2), href: "/daily-review",
      reason: "حاجات جه وقت مراجعتها عشان ما تتنسيش" });
  }
  if (load === "challenge") {
    add({ kind: "challenge", title: "تحدي: امتحان محاكي كامل بالوقت",
      minutes: 15, href: "/exam-simulator", reason: "مستواك عالي، جرّب نفسك زي امتحان المدرسة" });
  }
  if (!tasks.length) {
    add({ kind: "review", title: "مراجعة اليوم", minutes: budget, href: "/daily-review",
      reason: "مفيش أخطاء مفتوحة ولا كلمات صعبة — مراجعة خفيفة تثبت اللي اتعلمته" });
  }
  return { totalMinutes: tasks.reduce((s, t) => s + t.minutes, 0), load, loadNote, tasks };
}

// ------------------------------------------------- 9 bedtime word story
export interface BedtimeWord { word: string; meaning_ar: string; example_en?: string }
export function buildBedtimeStory(childName: string, words: BedtimeWord[], seed: string): { title: string; paragraphs: string[]; spoken: string } {
  const name = childName || "بطلنا";
  const picked = words.slice(0, 6);
  const rand = seedRand(seed);
  const places = ["غابة النجوم", "مدينة السحاب", "جزيرة الفوانيس", "وادي القمر"];
  const place = places[Math.floor(rand() * places.length)];
  const paragraphs: string[] = [
    `كان يا ما كان، في ${place}، بطل صغير اسمه ${name}. قبل أن ينام، قال له رفيق: «هيا نحكي قصة فيها كلماتك الصعبة، حتى تستيقظ غدًا وأنت تذكرها كلها».`,
  ];
  picked.forEach((w, i) => {
    const scenes = [
      `وفي الطريق وجدا بابًا مكتوبًا عليه «${w.word}»، وقال رفيق: معناها «${w.meaning_ar}». ردّدها ${name} بصوت عالٍ فانفتح الباب.`,
      `بعد ذلك ظهرت نجمة صغيرة سألت: «من يعرف ${w.word}؟» ابتسم ${name} وقال: «${w.meaning_ar}!» فأنارت النجمة له الطريق.`,
      `وعند النهر، كان هناك قارب ورقي اسمه ${w.word}، أي «${w.meaning_ar}». ركبه ${name} وعبر النهر وهو يغني الكلمة.`,
      `في آخر الطريق، كانت هناك شجرة كبيرة مكتوب على أوراقها ${w.word}، وكل ورقة تقول: «${w.meaning_ar}». حفظها ${name} من أول مرة.`,
      `وقبل أن يصلا، همست سحابة صغيرة: «${w.word}… ${w.meaning_ar}…» وردّد ${name} خلفها حتى صارت سهلة.`,
      `وأخيرًا، انفتح صندوق الكنز بكلمة السر: ${w.word}، ومعناها «${w.meaning_ar}». وكان في داخله نجمة ذهبية باسم ${name}.`,
    ];
    paragraphs.push(scenes[i % scenes.length]);
  });
  paragraphs.push(`عاد ${name} إلى سريره وهو سعيد، وقال رفيق: «تصبح على خير يا بطل، غدًا ستكون هذه الكلمات أسهل». ونام ${name} وحلم أنه يطير فوق ${place}.`);
  return {
    title: `قصة ${name} في ${place}`,
    paragraphs,
    spoken: paragraphs.join(" "),
  };
}

// ------------------------------------------- 10 voice honor announcer
export interface HonorChildStat {
  name: string; answered: number; accuracy: number; activeDays: number; badges: number; streak: number; level: number;
  /** 1-based place by week score /100 (same ranking as the family competition). */
  rank?: number;
  /** Week result out of 100. */
  weekScore?: number;
  /** True for girls, so the announcer uses feminine Fusha forms. */
  female?: boolean;
}

const FEMALE_FIRST_NAMES = new Set([
  "ريم", "reem", "مريم", "mariam", "maryam", "جانا", "jana", "فاطمة", "نور", "سارة", "هالة",
  "ليان", "جنى", "ملك", "حلا", "رنا", "دينا", "منى", "هدى", "آية", "سلمى", "فرح", "لينا",
  "جوري", "دانة", "شهد", "رهف", "لجين", "جود", "حنين", "رغد", "أمل", "هيا", "نورة", "وتين",
]);

/** Feminine phrasing for girls (ريم/مريم/جانا…); explicit flag wins over the name list. */
export function isFemaleHonorChild(c: { name: string; female?: boolean }): boolean {
  if (typeof c.female === "boolean") return c.female;
  const first = String(c.name || "").trim().toLowerCase().split(/\s+/)[0] || "";
  return FEMALE_FIRST_NAMES.has(first);
}

const RANK_WORDS_M = ["الأول", "الثاني", "الثالث", "الرابع", "الخامس", "السادس", "السابع", "الثامن", "التاسع", "العاشر"];
const RANK_WORDS_F = ["الأولى", "الثانية", "الثالثة", "الرابعة", "الخامسة", "السادسة", "السابعة", "الثامنة", "التاسعة", "العاشرة"];
export function honorRankWord(rank: number, female = false): string {
  const words = female ? RANK_WORDS_F : RANK_WORDS_M;
  return words[rank - 1] || `رقم ${rank}`;
}

export function honorAnnouncerScript(children: HonorChildStat[], weekFrom: string, weekTo: string): string {
  // Announce in week-score order, champion first — never in family-list order.
  const ordered = [...children].sort((a, b) =>
    (a.rank ?? Number.MAX_SAFE_INTEGER) - (b.rank ?? Number.MAX_SAFE_INTEGER) ||
    (b.weekScore ?? 0) - (a.weekScore ?? 0));
  const lines: string[] = [
    `أهلًا وسهلًا بكم في لوحة شرف العائلة! معكم رفيق، وهذه إنجازات الأسبوع من ${weekFrom} حتى ${weekTo}، مرتبة بنتيجة الأسبوع من مئة.`,
  ];
  const active = ordered.filter((c) => c.answered > 0 || (c.weekScore ?? 0) > 0);
  if (!active.length) {
    lines.push("ما زال هذا الأسبوع في أوله، وننتظر أبطالنا وبطلاتنا ليبدؤوا حتى نحتفل بهم. هيا يا أبطال!");
  } else {
    const champ = active[0];
    const f = isFemaleHonorChild(champ);
    lines.push(
      `ونبدأ ب${f ? "بطلة" : "بطل"} الأسبوع في المركز الأول: ${champ.name}` +
      (champ.weekScore !== undefined ? `، بنتيجة ${champ.weekScore} من مئة` : "") + "!"
    );
  }
  ordered.forEach((c, i) => {
    const f = isFemaleHonorChild(c);
    const rank = c.rank ?? i + 1;
    if (c.answered <= 0 && (c.weekScore ?? 0) <= 0) {
      lines.push(
        `وفي المركز ${honorRankWord(rank)} ${c.name}: ` +
        (f ? "لم تبدأ هذا الأسبوع بعد، وما زالت الفرصة أمامها لتلمع." : "لم يبدأ هذا الأسبوع بعد، وما زالت الفرصة أمامه ليلمع.") +
        (c.badges > 0 ? (f ? ` وقد كسبت ${c.badges} ${c.badges === 1 ? "شارة" : "شارات"}.` : ` وقد كسب ${c.badges} ${c.badges === 1 ? "شارة" : "شارات"}.`) : "")
      );
      return;
    }
    lines.push(
      `المركز ${honorRankWord(rank)}: ${f ? "البطلة" : "البطل"} ${c.name}` +
      (c.weekScore !== undefined ? `، ${f ? "نتيجتها" : "نتيجته"} ${c.weekScore} من مئة` : "") + ". " +
      `${f ? "أجابت" : "أجاب"} عن ${c.answered} سؤال، بدقة ${c.accuracy} بالمئة، ` +
      `${f ? "وذاكرت" : "وذاكر"} في ${c.activeDays} ${c.activeDays === 1 ? "يوم" : "أيام"}، ` +
      (c.badges > 0 ? `${f ? "وكسبت" : "وكسب"} ${c.badges} ${c.badges === 1 ? "شارة" : "شارات"}، ` : "") +
      (c.streak > 1 ? `ووصلت سلسلة ${f ? "مذاكرتها" : "مذاكرته"} إلى ${c.streak} أيام متتالية، ` : "") +
      `${f ? "وهي" : "وهو"} الآن في المستوى ${c.level}. ${f ? "أحسنتِ" : "أحسنت"} يا ${c.name}!`
    );
  });
  lines.push("هذه كانت إنجازات عائلتنا الجميلة هذا الأسبوع. لكل بطل وبطلة لحظتهما، والأسبوع القادم أجمل بإذن الله!");
  return lines.join(" ");
}

// ------------------------------------------------ 4 live family challenge
export interface FamilyPlayerResult { name: string; role: string; score: number; total: number; seconds: number; finished: boolean }
export function familyStandings(players: FamilyPlayerResult[]): FamilyPlayerResult[] {
  return [...players].sort((a, b) =>
    Number(b.finished) - Number(a.finished) || b.score - a.score || a.seconds - b.seconds);
}
export function familyWinner(players: FamilyPlayerResult[]): string | null {
  const done = players.filter((p) => p.finished);
  if (done.length < 2) return null;
  const [first, second] = familyStandings(done);
  if (first.score === second.score && first.seconds === second.seconds) return "تعادل! العيلة كلها كسبانة";
  return first.name;
}
export const FAMILY_ROLES = ["بابا", "ماما", "أخ", "أخت", "جدو", "تيتة"] as const;
export function familyRoomCode(rand: () => number = Math.random): string {
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 6; i++) code += chars[Math.floor(rand() * chars.length)];
  return code;
}

// --------------------------------------------- 2 exam simulator certificate
export function simulatorGrade(pct: number): { label: string; message: string } {
  if (pct >= 90) return { label: "ممتاز", message: "أداء يفرّح! إنت جاهز لامتحان المدرسة" };
  if (pct >= 75) return { label: "جيد جداً", message: "قربت من القمة، راجع الغلطات وهتوصل" };
  if (pct >= 60) return { label: "جيد", message: "بداية كويسة، شوية تدريب على اللي غلطت فيه" };
  if (pct >= 50) return { label: "مقبول", message: "عدّيت، بس راجع الدروس وجرّب تاني" };
  return { label: "محتاج مراجعة", message: "ما تزعلش، راجع بهدوء وجرّب محاكي تاني" };
}

// ------------------------------------------------------- 1 voice buddy
/** Split a spoken answer into TTS-friendly chunks (the TTS cap is ~260 chars). */
export function speechChunks(text: string, max = 220): string[] {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const sentences = clean.split(/(?<=[.!؟?])\s+/);
  const chunks: string[] = [];
  let cur = "";
  for (const s of sentences) {
    if (s.length > max) {
      if (cur) { chunks.push(cur); cur = ""; }
      for (let i = 0; i < s.length; i += max) chunks.push(s.slice(i, i + max));
      continue;
    }
    if ((cur + " " + s).trim().length > max) { chunks.push(cur); cur = s; }
    else cur = (cur + " " + s).trim();
  }
  if (cur) chunks.push(cur);
  return chunks;
}
