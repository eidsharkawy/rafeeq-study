/**
 * منطق زرار «رجوع» الموحّد.
 *
 * الفكرة: الزرار يرجع خطوة واحدة لورا في تاريخ التنقل الفعلي داخل
 * البرنامج، ولو مفيش خطوة سابقة (رابط مباشر / إعادة تحميل في تبويب
 * جديد) يرجع للمكان الطبيعي الأب للصفحة بدل ما يخرج من البرنامج.
 *
 * الصفحات اللي فيها حالة داخلية (مثل قصة مفتوحة داخل مكتبة القصص)
 * تسجّل معالج رجوع: أول ضغطة تقفل الحالة الداخلية وترجع للقائمة،
 * والضغطة اللي بعدها ترجع خطوة في التاريخ.
 */

/** صفحات رئيسية/خاصة لا يظهر فيها زرار الرجوع. */
const HIDDEN_EXACT = new Set(["/", "/login", "/offline"]);

/**
 * صفحات الطباعة والشهادات عندها أزرار رجوع خاصة بها (مخفية عند
 * الطباعة)، فلا نكرر الزرار العام فوقها.
 */
const HIDDEN_PREFIXES = [
  "/certificates/",
  "/auto-certificates/",
  "/quizzes/print/",
  "/parent/weekly-report-print",
  "/worksheet/",
];

export function shouldShowBack(pathname: string): boolean {
  if (!pathname || HIDDEN_EXACT.has(pathname)) return false;
  return !HIDDEN_PREFIXES.some((p) => pathname.startsWith(p));
}

/**
 * المكان الطبيعي الأب لكل صفحة، يُستخدم فقط عند غياب تاريخ سابق
 * داخل البرنامج. الصفحات الفرعية ترجع لقائمتها، وباقي الصفحات
 * ترجع للرئيسية (مذاكرتي / موادي).
 */
export function parentPathFor(pathname: string): string {
  const parts = pathname.split("/").filter(Boolean);
  if (parts.length === 0) return "/";
  const [head, second] = parts;

  switch (head) {
    case "play":
      // لعبة داخل درس → الدرس نفسه (أو الكلمات الصعبة / المراجعة / صالة الألعاب)
      if (second === "all-words") return "/games";
      if (second === "weak") return "/weak-words";
      if (second === "review") return "/review";
      return second ? `/folder/${second}` : "/";
    case "folder":
    case "kg":
      // درس/وحدة → الرئيسية (موادي) أو عالم الألعاب
      return head === "kg" && parts.length > 1 ? "/kg" : "/";
    case "parent":
      return parts.length > 1 ? "/parent" : "/";
    case "homework":
    case "lectures":
    case "challenges":
    case "exam":
    case "quizzes":
    case "times-tables":
    case "certificates":
    case "auto-certificates":
      return parts.length > 1 ? `/${head}` : "/";
    case "lab":
      return "/";
    default:
      return "/";
  }
}

/**
 * تحديث مكدّس مسارات التنقل داخل الجلسة.
 * - مسار جديد: يُضاف فوق المكدّس.
 * - الرجوع للمسار السابق مباشرة: يُحذف الحالي (pop).
 * - نفس المسار (إعادة تحميل/تحديث): لا تغيير.
 */
export function nextNavStack(stack: string[], pathname: string): string[] {
  if (!pathname) return stack;
  const top = stack[stack.length - 1];
  if (top === pathname) return stack;
  if (stack.length >= 2 && stack[stack.length - 2] === pathname) {
    return stack.slice(0, -1);
  }
  // حد أقصى معقول حتى لا يكبر المكدّس بلا نهاية في جلسة طويلة.
  return [...stack, pathname].slice(-50);
}

/** هل توجد خطوة سابقة فعلية داخل البرنامج يمكن الرجوع لها؟ */
export function hasPreviousInApp(stack: string[], pathname: string): boolean {
  return stack.length >= 2 && stack[stack.length - 1] === pathname;
}

/* ---------- معالجات الرجوع للحالات الداخلية ---------- */

type BackHandler = () => boolean;

const handlers: BackHandler[] = [];

/**
 * تسجيل معالج رجوع لحالة داخلية مفتوحة (قصة، إلخ).
 * المعالج يرجع true لو استهلك الضغطة (قفل الحالة الداخلية).
 * يرجع دالة لإلغاء التسجيل عند إغلاق الحالة أو مغادرة الصفحة.
 */
export function registerBackHandler(handler: BackHandler): () => void {
  handlers.push(handler);
  return () => {
    const i = handlers.indexOf(handler);
    if (i >= 0) handlers.splice(i, 1);
  };
}

/** تشغيل أحدث معالج مسجّل؛ true لو استهلك ضغطة الرجوع. */
export function consumeBackHandler(): boolean {
  const handler = handlers[handlers.length - 1];
  return handler ? handler() : false;
}
