import 'package:flutter_test/flutter_test.dart';
import 'package:rafiq_flutter/appearance.dart';
import 'package:rafiq_flutter/levels.dart';
import 'package:rafiq_flutter/prefs.dart';
import 'package:rafiq_flutter/screens/history.dart';
import 'package:rafiq_flutter/theme.dart';
import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  GoogleFonts.config.allowRuntimeFetching = false;

  group('DisplayPrefs', () {
    test('parses valid server values', () {
      final p = DisplayPrefs.fromJson({
        'theme': 'dark',
        'fontScale': 'xlarge',
        'companion': 'mini',
        'character': 'girl',
        'studentTheme': 'anime',
        'gameMode': true,
      });
      expect(p.theme, 'dark');
      expect(p.fontScale, 'xlarge');
      expect(p.textScale, 1.3);
      expect(p.studentTheme, 'anime');
      expect(p.gameMode, isTrue);
    });

    test('invalid values fall back to defaults like the server', () {
      final p = DisplayPrefs.fromJson({
        'theme': 'blue',
        'fontScale': 'huge',
        'studentTheme': 'neon',
      });
      expect(p.theme, 'light');
      expect(p.fontScale, 'normal');
      expect(p.studentTheme, 'retro');
      expect(p.textScale, 1.0);
    });

    test('copyWith + toJson round-trip', () {
      const p = DisplayPrefs();
      final q = p.copyWith(theme: 'dark');
      expect(q.toJson()['theme'], 'dark');
      expect(q.toJson()['studentTheme'], 'retro');
    });
  });

  group('levels map (نفس levels-map.ts)', () {
    test('level formula matches gamification', () {
      expect(levelFromXp(0), 1);
      expect(levelFromXp(99), 1);
      expect(levelFromXp(100), 2);
      expect(levelFromXp(250), 3);
    });

    test('stations: done/current/locked by real XP', () {
      final stations = buildLevelStations(250);
      expect(stations.length, greaterThanOrEqualTo(12));
      expect(stations[0].state, 'done');
      expect(stations[1].state, 'done');
      expect(stations[2].state, 'current');
      expect(stations[3].state, 'locked');
      expect(stations[3].requiredXp, 300);
      expect(stations[3].xpToUnlock, 50);
    });

    test('unported activities stay target-less (no dead links)', () {
      final stations = buildLevelStations(0);
      final words = stations.firstWhere((s) => s.activityLabel == 'الكلمات الصعبة');
      expect(words.target, isNull);
      final review =
          stations.firstWhere((s) => s.activityLabel == 'مراجعة اليوم');
      expect(review.target, 'review');
    });
  });

  group('appearance catalog', () {
    test('every field has unique valid ids and labels', () {
      for (final f in appearanceFields) {
        final ids = f.options.map((o) => o.id).toSet();
        expect(ids.length, f.options.length, reason: f.key);
        for (final o in f.options) {
          expect(o.labelAr, isNotEmpty);
        }
      }
    });

    test('resolve falls back to gender defaults for unknown ids', () {
      final boy = resolveAppearance({'skinTone': 'nope'}, 'boy');
      expect(boy['skinTone'], 'light');
      expect(boy['hairStyle'], 'short');
      final girl = resolveAppearance(null, 'girl');
      expect(girl['hairStyle'], 'long');
      expect(girl['outfit'], 'coral');
    });

    test('resolve keeps valid stored ids', () {
      final r = resolveAppearance({'outfit': 'purple', 'eyes': 'green'}, 'boy');
      expect(r['outfit'], 'purple');
      expect(r['eyes'], 'green');
    });
  });

  group('history filters', () {
    final now = DateTime(2026, 12, 19, 12);
    Map<String, dynamic> entry(String cat, DateTime at) => {
          'category': cat,
          'occurredAt': at.toIso8601String(),
          'title': 'x',
        };
    final entries = [
      entry('exam', DateTime(2026, 12, 19, 9)),
      entry('challenge', DateTime(2026, 12, 19, 10)),
      entry('training', DateTime(2026, 12, 15, 10)),
      entry('exam', DateTime(2026, 12, 1, 10)),
    ];

    test('today filter keeps only today', () {
      final out = filterHistoryEntries(entries,
          range: 'today', category: 'all', now: now);
      expect(out.length, 2);
    });

    test('week filter keeps last 7 days', () {
      final out = filterHistoryEntries(entries,
          range: 'week', category: 'all', now: now);
      expect(out.length, 3);
    });

    test('category filter composes with range', () {
      final out = filterHistoryEntries(entries,
          range: 'all', category: 'exam', now: now);
      expect(out.length, 2);
      final out2 = filterHistoryEntries(entries,
          range: 'today', category: 'exam', now: now);
      expect(out2.length, 1);
    });
  });

  group('student themes', () {
    test('three palettes exist with distinct primaries', () {
      final primaries = ['retro', 'cartoon', 'anime']
          .map((t) => studentThemePalette(t).primary)
          .toSet();
      expect(primaries.length, 3);
      expect(studentThemePalette('bogus').primary,
          studentThemePalette('retro').primary);
    });

    test('rafiqTheme builds for each student theme and brightness', () {
      for (final t in ['retro', 'cartoon', 'anime']) {
        for (final b in Brightness.values) {
          final theme = rafiqTheme(b, studentTheme: t);
          expect(theme.useMaterial3, isTrue);
        }
      }
    });
  });
}
