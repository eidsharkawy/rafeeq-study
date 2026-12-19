/// منطق نقي للدفعة ٢ (امتحانات/واجب) — قابل للاختبار من غير شبكة ولا واجهة.
/// الدرجات بنفس سلم الويب في `src/lib/mock-exam-core.ts` (mockExamGrade)
/// وتنسيق التعليقات على صورة الواجب هو نفسه تنسيق `src/lib/annotations.ts`
/// (إحداثيات معيّرة بعرض الصفحة).
library;

/// تقدير الامتحان من النسبة — نفس حدود الويب بالظبط.
({String label, int colorHex}) examGradeForPct(num pctRaw) {
  final p = pctRaw.isFinite ? pctRaw.clamp(0, 100) : 0;
  if (p >= 90) return (label: 'ممتاز', colorHex: 0xFF146B5E);
  if (p >= 80) return (label: 'جيد جدًا', colorHex: 0xFF146B5E);
  if (p >= 70) return (label: 'جيد', colorHex: 0xFF9A6B16);
  if (p >= 60) return (label: 'مقبول', colorHex: 0xFF9A6B16);
  return (label: 'يحتاج مراجعة', colorHex: 0xFFC93B3B);
}

/// مفتاح تسليم الامتحان — نفس صيغة الويب (`exam-submit-<id>`)، فإعادة
/// الإرسال بعد انقطاع النت بترجع النتيجة الأولى ومفيش XP مكرر.
String examSubmissionKey(String examId) => 'exam-submit-$examId';

/// تنسيق الساعة mm:ss زي `formatClock` في الويب.
String fmtClock(num secondsRaw) {
  final s = secondsRaw.isFinite && secondsRaw > 0 ? secondsRaw.round() : 0;
  final m = s ~/ 60;
  final r = s % 60;
  return '${m.toString().padLeft(2, '0')}:${r.toString().padLeft(2, '0')}';
}

/// ألوان القلم المسموحة في التعليق على صورة الواجب (نفس PEN_COLORS).
const List<String> kPenColors = ['#1F242B', '#2457A7', '#C93B3B', '#146B5E'];
const String kHighlightColor = '#F5C518';

double _clampN(num v, double lo, double hi) =>
    v.isFinite ? v.clamp(lo, hi).toDouble() : lo;
double _r4(num v) => (v * 10000).round() / 10000;

/// تعقيم عناصر التعليق زي `sanitizeAnnotations` في السيرفر: بيسقط أي
/// عنصر مش سليم، وبيقصّ القيم لنفس الحدود، فاللي بيتبعت دايمًا صالح.
List<Map<String, dynamic>> sanitizeAnnItems(dynamic raw, {int maxItems = 3000}) {
  if (raw is! List) return [];
  final out = <Map<String, dynamic>>[];
  final colorRe = RegExp(r'^#[0-9A-Fa-f]{6}$');
  for (final it in raw.take(maxItems)) {
    if (it is! Map) continue;
    final cRaw = it['c']?.toString() ?? '';
    final c = colorRe.hasMatch(cRaw) ? cRaw : '#1F242B';
    final t = it['t']?.toString() ?? '';
    if ((t == 'pen' || t == 'hl') && it['p'] is List) {
      final pts = (it['p'] as List)
          .take(4000)
          .map((n) => _r4(_clampN((n as num?) ?? 0, -0.5, 3)))
          .toList();
      if (pts.length < 2 || pts.length.isOdd) continue;
      out.add({
        't': t,
        'c': c,
        'w': _r4(_clampN((it['w'] as num?) ?? 0.004, 0.0005, 0.08)),
        'p': pts,
      });
    } else if (t == 'text' && it['text'] is String && (it['text'] as String).trim().isNotEmpty) {
      var text = it['text'] as String;
      if (text.length > 500) text = text.substring(0, 500);
      out.add({
        't': 'text',
        'c': c,
        's': _r4(_clampN((it['s'] as num?) ?? 0.035, 0.01, 0.12)),
        'x': _r4(_clampN((it['x'] as num?) ?? 0, -0.5, 1.5)),
        'y': _r4(_clampN((it['y'] as num?) ?? 0, -0.5, 3)),
        'text': text,
      });
    }
  }
  return out;
}

/// بناء جسم التعليقات الكامل {v:1, pages:{...}} من صفحات معقّمة.
Map<String, dynamic> annotationsBody(Map<String, List<Map<String, dynamic>>> pages) {
  final clean = <String, dynamic>{};
  pages.forEach((k, v) {
    final items = sanitizeAnnItems(v);
    if (items.isNotEmpty) clean[k] = items;
  });
  return {'v': 1, 'pages': clean};
}

/// قراءة صفحات التعليقات من رد الجلسة (بتعدي على التعقيم نفسه).
Map<String, List<Map<String, dynamic>>> parseAnnPages(dynamic annotations) {
  final out = <String, List<Map<String, dynamic>>>{};
  if (annotations is Map && annotations['pages'] is Map) {
    (annotations['pages'] as Map).forEach((k, v) {
      final items = sanitizeAnnItems(v);
      if (items.isNotEmpty) out[k.toString()] = items;
    });
  }
  return out;
}

/// تسميات مواد الواجب (نفس SUBJECT_LABELS في الويب).
const Map<String, String> kHomeworkSubjects = {
  'arabic': 'عربي',
  'english': 'إنجليزي',
  'math': 'رياضيات',
  'science': 'علوم',
  'social': 'دراسات',
  'religion': 'دين',
  'other': 'واجب',
};

/// خيارات ثواني كل سؤال في الامتحان التجريبي (MOCK_EXAM_SECONDS_OPTIONS).
const List<int> kExamSecondsOptions = [45, 60, 90];
const List<int> kExamCounts = [10, 20, 30];
