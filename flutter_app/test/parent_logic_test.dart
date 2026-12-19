import 'package:flutter_test/flutter_test.dart';
import 'package:rafiq_flutter/screens/parent.dart';

void main() {
  group('parentListFrom', () {
    test('extracts children key', () {
      final out = parentListFrom({
        'children': [
          {'id': '1', 'name': 'أ'},
          {'id': '2', 'name': 'ب'},
        ],
        'activeChildId': '1',
      });
      expect(out.length, 2);
      expect(out.first['name'], 'أ');
    });
    test('extracts explicit key first', () {
      final out = parentListFrom({
        'quizzes': [
          {'id': 'q1'}
        ],
        'other': [
          {'id': 'x'}
        ],
      }, ['quizzes']);
      expect(out.single['id'], 'q1');
    });
    test('empty when no list', () {
      expect(parentListFrom({'a': 1}), isEmpty);
    });
  });

  group('parentTabIds flags', () {
    test('locked flags hide plan and quizzes tabs', () {
      final tabs = parentTabIds({'studyPlanEnabled': false, 'parentQuizzesEnabled': false, 'isOwner': false});
      expect(tabs.contains('plan'), isFalse);
      expect(tabs.contains('quizzes'), isFalse);
      expect(tabs.contains('reports'), isFalse);
      expect(tabs.contains('summary'), isTrue);
    });
    test('enabled flags and owner show their tabs', () {
      final tabs = parentTabIds({'studyPlanEnabled': true, 'parentQuizzesEnabled': true, 'isOwner': true});
      expect(tabs.contains('plan'), isTrue);
      expect(tabs.contains('quizzes'), isTrue);
      expect(tabs.contains('reports'), isTrue);
      expect(tabs.contains('admin'), isTrue);
    });
  });

  group('flattenDisplay', () {
    test('flattens nested scalars and counts lists', () {
      final rows = flattenDisplay({
        'summary': {'xp': 10},
        'items': [1, 2, 3],
      });
      expect(rows.any((r) => r.$1.contains('xp') && r.$2 == '10'), isTrue);
      expect(rows.any((r) => r.$2 == '3 عنصر'), isTrue);
    });
  });
}
