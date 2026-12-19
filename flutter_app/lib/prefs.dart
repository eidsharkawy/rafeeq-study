import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'api.dart';

/// بوابة صوت عامة بسيطة: كتم الصوت محلي لكل طالب (مطابق لسلوك الويب —
/// مفيش حقل صوت خادمي للطالب)، وشاشات التشغيل بتستشير العلم ده قبل النطق.
class SoundGate {
  static bool muted = false;
}

/// إعدادات عرض الطالب — نفس عقد `/api/display-prefs` بالظبط.
/// قيم غير صالحة بتتحول للافتراضي بهدوء (السيرفر بيعمل كده كمان).
class DisplayPrefs {
  const DisplayPrefs({
    this.theme = 'light',
    this.fontScale = 'normal',
    this.companion = 'full',
    this.character = 'boy',
    this.studentTheme = 'retro',
    this.gameMode = false,
  });

  final String theme; // light | dark
  final String fontScale; // normal | large | xlarge
  final String companion; // full | mini | hidden
  final String character; // boy | girl
  final String studentTheme; // retro | cartoon | anime
  final bool gameMode;

  factory DisplayPrefs.fromJson(Map<String, dynamic> j) {
    String pick(Object? v, List<String> allowed, String fallback) =>
        allowed.contains(v) ? v as String : fallback;
    return DisplayPrefs(
      theme: pick(j['theme'], const ['light', 'dark'], 'light'),
      fontScale:
          pick(j['fontScale'], const ['normal', 'large', 'xlarge'], 'normal'),
      companion:
          pick(j['companion'], const ['full', 'mini', 'hidden'], 'full'),
      character: pick(j['character'], const ['boy', 'girl'], 'boy'),
      studentTheme:
          pick(j['studentTheme'], const ['retro', 'cartoon', 'anime'], 'retro'),
      gameMode: j['gameMode'] == true,
    );
  }

  Map<String, dynamic> toJson() => {
        'theme': theme,
        'fontScale': fontScale,
        'companion': companion,
        'character': character,
        'studentTheme': studentTheme,
        'gameMode': gameMode,
      };

  DisplayPrefs copyWith({
    String? theme,
    String? fontScale,
    String? companion,
    String? character,
    String? studentTheme,
    bool? gameMode,
  }) =>
      DisplayPrefs(
        theme: theme ?? this.theme,
        fontScale: fontScale ?? this.fontScale,
        companion: companion ?? this.companion,
        character: character ?? this.character,
        studentTheme: studentTheme ?? this.studentTheme,
        gameMode: gameMode ?? this.gameMode,
      );

  /// مضاعف حجم الخط اللي بيتركب على MediaQuery.
  double get textScale =>
      fontScale == 'large' ? 1.15 : fontScale == 'xlarge' ? 1.3 : 1.0;
}

/// متحكم إعدادات الطالب: بيحمل display-prefs عند الدخول، بيطبق أي تغيير
/// فورًا على الواجهة، وبيحفظه على السيرفر في نفس اللحظة (PUT جزئي).
/// كتم الصوت محلي لكل طالب في SharedPreferences بمفتاح `sound_muted:<id>`.
class StudentPrefsController extends ChangeNotifier {
  StudentPrefsController(this._api);

  final Api _api;
  DisplayPrefs prefs = const DisplayPrefs();
  bool soundMuted = false;
  String? _childId;
  bool loaded = false;

  Future<void> loadFor(Map<String, dynamic>? student) async {
    _childId = student?['id']?.toString();
    if (_childId == null) {
      loaded = false;
      notifyListeners();
      return;
    }
    final sp = await SharedPreferences.getInstance();
    soundMuted = sp.getBool('sound_muted:$_childId') ?? false;
    SoundGate.muted = soundMuted;
    try {
      final remote = await _api.displayPrefs();
      if (remote != null) prefs = DisplayPrefs.fromJson(remote);
    } catch (_) {
      // من غير نت بنفضل على آخر قيم معروفة/الافتراضي.
    }
    loaded = true;
    notifyListeners();
  }

  /// تطبيق فوري + حفظ خادمي جزئي. بيرجع false لو الحفظ فشل (القيمة
  /// المطبقة بتفضل ظاهرة، والشاشة بتعرض تنبيه).
  Future<bool> update(DisplayPrefs next, Map<String, dynamic> patch) async {
    prefs = next;
    notifyListeners();
    try {
      final saved = await _api.saveDisplayPrefs(patch);
      if (saved != null) {
        prefs = DisplayPrefs.fromJson(saved);
        notifyListeners();
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  Future<void> setSoundMuted(bool muted) async {
    soundMuted = muted;
    SoundGate.muted = muted;
    notifyListeners();
    final sp = await SharedPreferences.getInstance();
    if (_childId != null) {
      await sp.setBool('sound_muted:$_childId', muted);
    }
  }

  void clear() {
    _childId = null;
    prefs = const DisplayPrefs();
    soundMuted = false;
    SoundGate.muted = false;
    loaded = false;
    notifyListeners();
  }
}
