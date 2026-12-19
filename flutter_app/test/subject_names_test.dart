import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:rafiq_flutter/screens/home.dart';
import 'package:rafiq_flutter/subject_names.dart';

void main() {
  group('subjectShortName — من subject_type (المصدر الأساسي)', () {
    test('science مع اسم كتاب طويل ← العلوم', () {
      expect(
        subjectShortName(
            {'name': 'العلوم — الامتحان', 'subject_type': 'science'}),
        'العلوم',
      );
    });

    test('arabic ← اللغة العربية واسم الكتاب سطر ثانوي', () {
      final folder = {
        'name': 'اللغة العربية — الأضواء',
        'subject_type': 'arabic'
      };
      expect(subjectShortName(folder), 'اللغة العربية');
      expect(subjectBookLine(folder), 'اللغة العربية — الأضواء');
    });

    test('english مع اسم كتاب إنجليزي طويل ← اللغة الإنجليزية', () {
      expect(
        subjectShortName({
          'name': 'English Primary 4 First Term',
          'subject_type': 'english',
        }),
        'اللغة الإنجليزية',
      );
    });

    test('social ← الدراسات الاجتماعية، math ← الرياضيات', () {
      expect(subjectShortName({'name': 'س', 'subject_type': 'social'}),
          'الدراسات الاجتماعية');
      expect(
          subjectShortName({'name': 'س', 'subject_type': 'math'}), 'الرياضيات');
    });

    test('اسم المجلد هو نفسه الاسم المختصر ← مفيش سطر كتاب مكرر', () {
      final folder = {'name': 'العلوم', 'subject_type': 'science'};
      expect(subjectBookLine(folder), isNull);
    });
  });

  group('subjectShortName — اشتقاق من الاسم عند غياب subject_type', () {
    test('other + «الرياضيات — المعاصر» ← الرياضيات', () {
      expect(
        subjectShortName(
            {'name': 'الرياضيات — المعاصر', 'subject_type': 'other'}),
        'الرياضيات',
      );
    });

    test('من غير نوع + اسم إنجليزي ← اللغة الإنجليزية', () {
      expect(
        subjectShortName({'name': 'English Primary 4 First Term'}),
        'اللغة الإنجليزية',
      );
    });

    test('«الامتحان - الدراسات» ← الدراسات الاجتماعية (السلسلة مش مادة)', () {
      expect(
        subjectShortName(
            {'name': 'الامتحان - الدراسات', 'subject_type': 'other'}),
        'الدراسات الاجتماعية',
      );
    });

    test('اسم غير معروف ← أول مقطع من الاسم', () {
      expect(
        subjectShortName({'name': 'نادي القراءة — المستوى الأول'}),
        'نادي القراءة',
      );
    });
  });

  testWidgets('SubjectCard بيعرض الاسم المختصر والكتاب سطر صغير من غير قص',
      (tester) async {
    tester.view.physicalSize = const Size(320, 200);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: SubjectCard(
            subjectRoot: true,
            folder: const {
              'name': 'العلوم — الامتحان',
              'subject_type': 'science',
              'questions_count': 120,
            },
            onTap: () {},
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('العلوم'), findsOneWidget);
    expect(find.text('العلوم — الامتحان'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}
