/**
 * Virtual Science Lab Workbench: pure scene resolver, tool icons, and physics helpers.
 * Zero Node/DOM globals and erasable TypeScript so both Next.js and Node `--test` can import directly.
 */

export type WorkbenchSceneId =
  | "chem-reaction"
  | "yeast-balloon"
  | "diffusion-compress"
  | "food-test"
  | "crystal-soil"
  | "celery-water"
  | "desert-leaf"
  | "seed-germination"
  | "flower-fruit"
  | "insect-builder"
  | "photosynthesis"
  | "equation-balance"
  | "shadow"
  | "sundial"
  | "sun-shade"
  | "light-reflect"
  | "lens-focus"
  | "sound-wave"
  | "string-phone"
  | "wind-car"
  | "rubber-band"
  | "wet-sand-sled"
  | "temp-state"
  | "heat-transfer"
  | "thermal-systems"
  | "soil-water"
  | "tectonic-plates"
  | "guided-bench";

export interface WorkbenchSceneMeta {
  id: WorkbenchSceneId;
  title: string;
  subtitle: string;
  instruction: string;
}

const SIM_META: Record<Exclude<WorkbenchSceneId, "guided-bench">, Omit<WorkbenchSceneMeta, "id">> = {
  "chem-reaction": {
    title: "معمل التفاعلات الكيميائية",
    subtitle: "اخلط المواد وشاهد الفوران وتغير اللون",
    instruction: "اسحب الخل وبيكربونات الصوديوم إلى الكأس، واسحب الليمون على شريحة التفاح ثم سرّع الزمن.",
  },
  "yeast-balloon": {
    title: "مختبر التنفس الخلوي (الخميرة والبالون)",
    subtitle: "شاهد انطلاق غاز ثاني أكسيد الكربون ونفخ البالون",
    instruction: "اسحب الماء الدافئ والسكر والخميرة داخل الزجاجة، ثم ثبّت البالون فوق الفوهة.",
  },
  "diffusion-compress": {
    title: "معمل الانتشار والانضغاط في حالات المادة",
    subtitle: "قارن حركة الجزيئات بين الساخن والبارد والهواء والماء",
    instruction: "اسحب القطارة فوق الكأسين، ثم اسحب مكبس الحقنة لاختبار قابلية الانضغاط.",
  },
  "food-test": {
    title: "مختبر الكشف عن الدهون والكربوهيدرات",
    subtitle: "اختبر عينات الطعام على الورق وافحص الأثر بالعدسة",
    instruction: "اسحب قطرة الماء والزيت وشريحة البطاطس إلى الخانات، ثم استخدم العدسة بعد الجفاف.",
  },
  "crystal-soil": {
    title: "معمل فصل التربة وتبلر الأملاح",
    subtitle: "راقب ترسب طبقات التربة ونمو بلورات الملح على الخيط",
    instruction: "اسحب التربة والماء داخل البرطمان ورُجّه، أو جرّب تبويب تبلر الملح.",
  },
  "celery-water": {
    title: "مختبر صعود الماء داخل ساق النبات",
    subtitle: "تتبع حركة الماء الملون في أوعية الخشب حتى الأوراق",
    instruction: "اسحب الماء ثم الملون الأحمر ثم عود الكرفس داخل الكأس لمراقبة صعود اللون.",
  },
  "desert-leaf": {
    title: "مختبر تكيف أوراق الصحراء",
    subtitle: "قارن تبخر الماء من الورقة المفرودة والورقة الملفوفة",
    instruction: "اسحب كوب الماء لترطيب المنديلين، ثم اسحب شمس الصحراء وشاهد نسبة التبخر.",
  },
  "seed-germination": {
    title: "مختبر إنبات البذور ومراقبة النمو",
    subtitle: "فرّق بين الأوراق البذرية والأوراق الحقيقية يوماً بيوم",
    instruction: "اسحب حبات الفول ثم الماء والضوء على القطن، وحرّك شريط الأيام لمتابعة الإنبات.",
  },
  "flower-fruit": {
    title: "مختبر تشريح الثمرة والبذور",
    subtitle: "افتح الثمرة وافحص البذور بالعدسة المكبرة",
    instruction: "اسحب أداة الفتح الآمن فوق الثمرة، ثم اسحب العدسة المكبرة فوق البذور.",
  },
  "insect-builder": {
    title: "معمل تركيب جسم الحشرة وتحول الفراشة",
    subtitle: "ركّب أجزاء الحشرة البالغة في مواضعها الصحيحة",
    instruction: "اسحب كل جزء من الأجزاء (الرأس، الصدر، البطن، 6 أرجل، الجناحين) إلى مكانه في النموذج.",
  },
  photosynthesis: {
    title: "مختبر البناء الضوئي وانطلاق الأكسجين",
    subtitle: "اختبر أثر الضوء والظلام والحرارة على الفقاعات",
    instruction: "اسحب النبات إلى الكأس ثم ضع مصباح الشمس (أو الغطاء المعتم) وراقب فقاعات الأكسجين.",
  },
  "equation-balance": {
    title: "ميزان وزن المعادلة الكيميائية",
    subtitle: "طبّق قانون بقاء الكتلة بين المتفاعلات والنواتج",
    instruction: "اسحب الجزيئات إلى كفتي الميزان حتى تتساوى ذرات الهيدروجين والأكسجين وتتزن الكفتان.",
  },
  shadow: {
    title: "معمل الضوء والظل التفاعلي",
    subtitle: "حرّك الشمس والكشاف حول الجسم وراقب تغير الظل",
    instruction: "اسحب الشمس في السماء بالماوس أو اللمس، وبدّل بين الكوب المعتم والزجاج الشفاف.",
  },
  sundial: {
    title: "مختبر الساعة الشمسية والبوصلة",
    subtitle: "ثبّت القلم وتتبع حركة الظل مع تغير موقع الشمس",
    instruction: "اسحب قلم الرصاص فوق الصلصال في مركز الساعة، ثم حرّك الشمس من الصباح للعصر.",
  },
  "sun-shade": {
    title: "مختبر مقارنة الشمس والظل",
    subtitle: "قِس درجة الحرارة وسرعة الجفاف في الموضعين",
    instruction: "اسحب المناديل المبللة والترمومتر إلى المنطقة المشمسة والمظللة لمقارنة القراءات.",
  },
  "light-reflect": {
    title: "مختبر انعكاس الضوء على الأسطح",
    subtitle: "قارن الانعكاس المنتظم على المرآة بالتشتت على الخشب",
    instruction: "اسحب المرآة أو السطح الخشن إلى القاعدة، ثم اسحب الكشاف لتغيير زاوية السقوط.",
  },
  "lens-focus": {
    title: "مختبر تجميع الضوء بالعدسة المكبرة",
    subtitle: "حرّك العدسة على المسطرة حتى تتجمع الأشعة في بؤرة",
    instruction: "اسحب العدسة المكبرة يميناً ويساراً حتى تصل لأصغر بقعة ضوئية وأعلى تركيز.",
  },
  "sound-wave": {
    title: "مختبر اهتزاز المسطرة والموجات الصوتية",
    subtitle: "شدّ طرف المسطرة واتركها تهتز وترى تأثير الصوت",
    instruction: "اسحب طرف المسطرة لأسفل بالماوس ثم افلتها لتشاهد الاهتزاز وتسمع النغمة.",
  },
  "string-phone": {
    title: "مختبر الهاتف الخيطي وانتقال الصوت",
    subtitle: "اختبر الفرق بين الخيط المشدود والخيط المرتخي",
    instruction: "اسحب الكوب الثاني لشد الخيط جيداً ثم اضغط «تكلّم في الكوب» لمراقبة الموجة.",
  },
  "wind-car": {
    title: "مضمار السيارة الشراعية وقوة الرياح",
    subtitle: "ركّب الشراع وجرّب قوة الرياح وقِس المسافة بالمسطرة",
    instruction: "اسحب الشراع الصغير أو الكبير فوق السيارة ثم فعّل مروحة الرياح.",
  },
  "rubber-band": {
    title: "مضمار قاذفة الأشرطة المطاطية",
    subtitle: "اسحب السيارة للخلف لشد المطاط وأطلقها لقياس المسافة",
    instruction: "اسحب عدد الأشرطة إلى الوتد، ثم اسحب السيارة للخلف وافلتها لتنطلق.",
  },
  "wet-sand-sled": {
    title: "مختبر قدماء المصريين: سحب التمثال على الرمل",
    subtitle: "اكتشف كيف يقلل ترطيب الرمل من الاحتكاك",
    instruction: "اسحب التمثال فوق الزلاجة وجرّب سحبه على الرمل الجاف، ثم اسحب الماء لترطيب الرمل واسحبه ثانية.",
  },
  "temp-state": {
    title: "مختبر تحولات حالات المادة بالحرارة",
    subtitle: "راقب تحول الثلج إلى ماء وبخار وحركة الجزيئات",
    instruction: "اسحب مكعبات الثلج إلى الكأس ثم اسحب السخان أو التبريد وراقب الترمومتر والجزيئات.",
  },
  "heat-transfer": {
    title: "معمل التوصيل والحمل الحراري",
    subtitle: "قارن الملاعق في الماء الدافئ وتيارات الهواء في الغرفة",
    instruction: "اسحب الملعقة المعدنية والخشبية داخل الماء الدافئ، أو ركّب المدفأة والفريزر في الغرفة.",
  },
  "thermal-systems": {
    title: "معمل الأنظمة الحرارية والسعة الحرارية",
    subtitle: "اختبر النظام المفتوح والمغلق والمعزول وأثر الكتلة",
    instruction: "اسحب الغطاء أو العازل الحراري فوق الكأس، وجرّب مضاعفة كتلة الماء.",
  },
  "soil-water": {
    title: "مختبر نفاذية الماء في التربة",
    subtitle: "قارن تسرب الماء في التربة الرملية والتربة الطينية",
    instruction: "اسحب الرمل والطين إلى القمعين، ثم اسحب إبريق الماء فوق كل قمع.",
  },
  "tectonic-plates": {
    title: "محاكي حركات الصفائح التكتونية",
    subtitle: "حرّك الصفائح بيدك وشاهد الجبال والمحيطات والصدوع",
    instruction: "اختر نوع الحركة ثم اسحب الصفيحتين بيدك مباشرة لمشاهدة التضاريس تتكون.",
  },
};

const KNOWN_SIM_SET = new Set<string>(Object.keys(SIM_META));

export function resolveWorkbenchScene(lab: {
  title: string;
  goal?: string;
  tools?: string[];
  sim?: { type?: string; title?: string; caption?: string } | null;
}): WorkbenchSceneMeta {
  const simType = lab.sim?.type;
  if (simType && KNOWN_SIM_SET.has(simType)) {
    const id = simType as Exclude<WorkbenchSceneId, "guided-bench">;
    const base = SIM_META[id];
    return {
      id,
      title: lab.sim?.title?.trim() || base.title,
      subtitle: lab.sim?.caption?.trim() || base.subtitle,
      instruction: base.instruction,
    };
  }

  const hay = `${lab.title} ${lab.goal || ""} ${(lab.tools || []).join(" ")}`;

  const pick = (id: Exclude<WorkbenchSceneId, "guided-bench">): WorkbenchSceneMeta => ({
    id,
    ...SIM_META[id],
  });

  if (/خميرة|التنفس الخلوي/.test(hay)) return pick("yeast-balloon");
  if (/بيكربونات|شواهد التفاعل|خل طعام/.test(hay)) return pick("chem-reaction");
  if (/الانتشار|حقنة|الانضغاط/.test(hay)) return pick("diffusion-compress");
  if (/الدهون|الكربوهيدرات|بطاطس/.test(hay)) return pick("food-test");
  if (/تبلر|الأملاح|مكونات التربة|برطمان/.test(hay)) return pick("crystal-soil");
  if (/كرفس|رحلة الماء|داخل الساق/.test(hay)) return pick("celery-water");
  if (/الصحراء|أوراق الصحراء/.test(hay)) return pick("desert-leaf");
  if (/الفراشة|الشرنقة|جسم الحشرة|الحشرة البالغة/.test(hay)) return pick("insect-builder");
  if (/الأوراق البذرية|الإنبات|فول/.test(hay)) return pick("seed-germination");
  if (/من الزهرة|الثمرة|فلفل/.test(hay)) return pick("flower-fruit");
  if (/ساعة شمسية|البوصلة/.test(hay)) return pick("sundial");
  if (/المشمس|المظلل/.test(hay)) return pick("sun-shade");
  if (/الهاتف الخيطي|كوبان ورقيان/.test(hay)) return pick("string-phone");
  if (/السيارة الشراعية|قوة الرياح|حجم الشراع/.test(hay)) return pick("wind-car");
  if (/التماثيل|الزلاجة|رمل جاف/.test(hay)) return pick("wet-sand-sled");
  if (/الظل/.test(hay)) return pick("shadow");
  if (/عدسة مكبرة/.test(hay) && /ضوء|كشاف/.test(hay)) return pick("lens-focus");
  if (/الانعكاس|مرآتان|المرآة/.test(hay)) return pick("light-reflect");
  if (/الصوت|اهتزاز|مسطرة/.test(hay) && /صوت|اهتزاز/.test(hay)) return pick("sound-wave");
  if (/مطاطي|أشرطة/.test(hay)) return pick("rubber-band");
  if (/ثلج|التبخر|الحالة الفيزيائية/.test(hay)) return pick("temp-state");
  if (/التوصيل|الاتزان الحراري/.test(hay)) return pick("heat-transfer");
  if (/النظام المغلق|تأثير الكتلة/.test(hay)) return pick("thermal-systems");
  if (/البناء الضوئي|أكسجين|الإيلوديا/.test(hay)) return pick("photosynthesis");
  if (/الصفائح التكتونية|التضاريس/.test(hay)) return pick("tectonic-plates");
  if (/وزن المعادلة|بقاء الكتلة/.test(hay)) return pick("equation-balance");
  if (/نفاذية الماء|الرملية.*الطينية/.test(hay)) return pick("soil-water");

  return {
    id: "guided-bench",
    title: "منضدة المختبر التفاعلية",
    subtitle: "اسحب الأدوات إلى منضدة التجربة وشغّل المحاكاة",
    instruction: "اسحب كل أداة من الرف وضعها فوق طاولة المختبر، ثم اضغط «شغّل التجربة» لمشاهدة النتيجة.",
  };
}

export function pickToolIcon(toolText: string): string {
  const t = toolText || "";
  if (/ماء|كوب|زجاجة|برطمان/.test(t)) return "🧪";
  if (/ثلج|مكعب/.test(t)) return "🧊";
  if (/كشاف|ضوء|شمس/.test(t)) return "🔦";
  if (/مرآة/.test(t)) return "🪞";
  if (/عدسة/.test(t)) return "🔍";
  if (/نبات|ورق|كرفس|بذور|فول|زهرة/.test(t)) return "🌿";
  if (/ثمرة|فلفل|طماطم|تفاح|ليمون/.test(t)) return "🍋";
  if (/بالون/.test(t)) return "🎈";
  if (/سيارة|شراع/.test(t)) return "🚗";
  if (/ملح|سكر|بيكربونات|خميرة|رمل|تربة/.test(t)) return "🧂";
  if (/مسطرة|متر|قياس/.test(t)) return "📏";
  if (/ساعة/.test(t)) return "⏱️";
  if (/خيط|مطاط|أستك/.test(t)) return "🧵";
  if (/ملعقة/.test(t)) return "🥄";
  if (/منديل|قطن/.test(t)) return "🧻";
  return "🔬";
}

export function computeBalloonInflation(opts: {
  hasYeast: boolean;
  hasSugar: boolean;
  hasWarmWater: boolean;
  hasBalloon: boolean;
}): number {
  if (!opts.hasBalloon) return 0;
  if (opts.hasYeast && opts.hasSugar && opts.hasWarmWater) return 100;
  if (opts.hasYeast && opts.hasWarmWater) return 35;
  if (opts.hasYeast && opts.hasSugar) return 20;
  return 8;
}

export function computeEquationBalance(
  h2: number,
  o2: number,
  h2o: number
): {
  leftH: number;
  leftO: number;
  rightH: number;
  rightO: number;
  balanced: boolean;
  tiltDeg: number;
} {
  const leftH = h2 * 2;
  const leftO = o2 * 2;
  const rightH = h2o * 2;
  const rightO = h2o * 1;
  const leftAtoms = leftH + leftO;
  const rightAtoms = rightH + rightO;
  const balanced = leftH === rightH && leftO === rightO;
  const diff = Math.max(-6, Math.min(6, leftAtoms - rightAtoms));
  const tiltDeg = balanced ? 0 : diff === 0 ? -4 : diff * -2.2;
  return { leftH, leftO, rightH, rightO, balanced, tiltDeg };
}

export function computeSledGlide(opts: {
  hasStatue: boolean;
  isWetSand: boolean;
  pullForce: number;
}): {
  distanceCm: number;
  frictionLabel: string;
  moved: boolean;
} {
  const force = Math.max(0, Math.min(100, opts.pullForce));
  if (!opts.hasStatue) {
    const dist = Math.round(force * 0.9);
    return { distanceCm: dist, frictionLabel: "زلاجة فارغة خفيفة", moved: force > 10 };
  }
  if (!opts.isWetSand) {
    const dist = Math.round(force * 0.18);
    return {
      distanceCm: dist,
      frictionLabel: "احتكاك مرتفع: تتراكم الرمال الجافة أمام الزلاجة فتتوقف بسرعة!",
      moved: force > 25,
    };
  }
  const dist = Math.round(force * 0.88);
  return {
    distanceCm: dist,
    frictionLabel: "احتكاك منخفض: الماء يربط حبيبات الرمل فتنساب الزلاجة بسلاسة!",
    moved: force > 10,
  };
}
