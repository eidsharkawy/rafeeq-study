import 'package:flutter_test/flutter_test.dart';
import 'package:rafiq_flutter/batch2_logic.dart';

void main() {
  group('examGradeForPct — نفس سلم الويب', () {
    test('الحدود', () {
      expect(examGradeForPct(95).label, 'ممتاز');
      expect(examGradeForPct(90).label, 'ممتاز');
      expect(examGradeForPct(85).label, 'جيد جدًا');
      expect(examGradeForPct(70).label, 'جيد');
      expect(examGradeForPct(60).label, 'مقبول');
      expect(examGradeForPct(59).label, 'يحتاج مراجعة');
      expect(examGradeForPct(double.nan).label, 'يحتاج مراجعة');
    });
  });

  test('examSubmissionKey نفس صيغة الويب', () {
    expect(examSubmissionKey('ex_1'), 'exam-submit-ex_1');
  });

  test('fmtClock', () {
    expect(fmtClock(0), '00:00');
    expect(fmtClock(65), '01:05');
    expect(fmtClock(600), '10:00');
    expect(fmtClock(-5), '00:00');
  });

  group('sanitizeAnnItems', () {
    test('بيعدي الشخبطة السليمة وبيقص القيم', () {
      final out = sanitizeAnnItems([
        {'t': 'pen', 'c': '#2457A7', 'w': 0.004, 'p': [0.1, 0.2, 9.0, 0.4]},
        {'t': 'text', 'c': 'red', 's': 0.04, 'x': 0.1, 'y': 0.2, 'text': 'حل'},
      ]);
      expect(out.length, 2);
      expect(out[0]['p'], [0.1, 0.2, 3.0, 0.4]);
      expect(out[1]['c'], '#1F242B'); // لون غير صالح بيرجع للافتراضي
    });
    test('بيسقط العناصر الفاسدة', () {
      final out = sanitizeAnnItems([
        {'t': 'pen', 'p': [0.1]}, // عدد فردي
        {'t': 'text', 'text': '   '},
        {'t': 'unknown'},
        'junk',
      ]);
      expect(out, isEmpty);
    });
    test('annotationsBody + parseAnnPages رايح جاي', () {
      final body = annotationsBody({
        '0': [
          {'t': 'hl', 'c': '#F5C518', 'w': 0.02, 'p': [0.0, 0.5, 1.0, 0.5]},
        ],
        '1': [],
      });
      expect((body['pages'] as Map).keys, ['0']);
      final back = parseAnnPages(body);
      expect(back['0']!.single['t'], 'hl');
    });
  });
}
