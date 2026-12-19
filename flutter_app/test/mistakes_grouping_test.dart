import 'package:flutter_test/flutter_test.dart';
import 'package:rafiq_flutter/screens/mistakes.dart';

void main() {
  group('groupMistakesBySubject — تصنيف بنك الأخطاء حسب المادة المختصرة', () {
    test('بيجمع حسب subject_type ويرجع أسماء مختصرة', () {
      final groups = groupMistakesBySubject([
        {
          'question_id': 'q1',
          'subject_name': 'العلوم — الامتحان',
          'subject_type': 'science',
        },
        {
          'question_id': 'q2',
          'subject_name': 'English Primary 4 First Term',
          'subject_type': 'english',
        },
        {
          'question_id': 'q3',
          'subject_name': 'العلوم — الامتحان',
          'subject_type': 'science',
        },
      ]);
      expect(groups.keys, containsAll(['العلوم', 'اللغة الإنجليزية']));
      expect(groups['العلوم']!.length, 2);
      expect(groups['اللغة الإنجليزية']!.length, 1);
    });

    test('من غير subject_type بيشتق من اسم المادة', () {
      final groups = groupMistakesBySubject([
        {
          'question_id': 'q9',
          'subject_name': 'الامتحان - الدراسات الاجتماعية',
          'subject_type': 'other',
        },
      ]);
      expect(groups.keys.single, 'الدراسات الاجتماعية');
    });

    test('قائمة فاضية ← خريطة فاضية', () {
      expect(groupMistakesBySubject([]), isEmpty);
    });
  });
}
