/// خريطة المستويات — نقل حرفي لمنطق `levels-map.ts` في الويب:
/// المستوى = floor(xpTotal/100)+1، وكل محطة نشاط حقيقي بيفتح من
/// جوّه التطبيق (الأنشطة اللي لسه ما اتنقلتش لFlutter مش بتظهر كمحطات
/// قابلة للفتح — بتظهر مقفولة بملحوظة «قريبًا في التطبيق» بدل رابط ميت).
class LevelStation {
  const LevelStation({
    required this.level,
    required this.activityLabel,
    required this.emoji,
    required this.target,
    required this.requiredXp,
    required this.state,
    required this.xpToUnlock,
  });

  final int level;
  final String activityLabel;
  final String emoji;

  /// وجهة داخل التطبيق: review | mistakes | challenges | library |
  /// progress | plan | focus — أو null لو النشاط لسه ما اتنقلش.
  final String? target;
  final int requiredXp;

  /// done | current | locked
  final String state;
  final int xpToUnlock;
}

const int xpPerLevel = 100;

int levelFromXp(int xpTotal) {
  final xp = xpTotal < 0 ? 0 : xpTotal;
  return xp ~/ xpPerLevel + 1;
}

/// أنشطة المحطات بالترتيب — نفس قائمة الويب القياسية، مربوطة بوجهات
/// التطبيق الحالية قدر الإمكان.
const List<({String label, String emoji, String? target})>
    _standardActivities = [
  (label: 'مراجعة اليوم', emoji: '🗓️', target: 'review'),
  (label: 'الكلمات الصعبة', emoji: '💪', target: null),
  (label: 'جدول الضرب', emoji: '✖️', target: null),
  (label: 'تحدي اليوم', emoji: '⚔️', target: 'challenges'),
  (label: 'بنك الأخطاء', emoji: '🎯', target: 'mistakes'),
  (label: 'خطة المذاكرة', emoji: '📚', target: 'plan'),
  (label: 'مؤقت التركيز', emoji: '⏱️', target: 'focus'),
  (label: 'المكتبة', emoji: '🏛️', target: 'library'),
];

List<LevelStation> buildLevelStations(int xpTotal, {int minStations = 12}) {
  final xp = xpTotal < 0 ? 0 : xpTotal;
  final current = levelFromXp(xp);
  final count = current + 3 > minStations ? current + 3 : minStations;
  return List.generate(count, (i) {
    final level = i + 1;
    final activity = _standardActivities[i % _standardActivities.length];
    final required = (level - 1) * xpPerLevel;
    return LevelStation(
      level: level,
      activityLabel: activity.label,
      emoji: activity.emoji,
      target: activity.target,
      requiredXp: required,
      state: level < current
          ? 'done'
          : level == current
              ? 'current'
              : 'locked',
      xpToUnlock: required > xp ? required - xp : 0,
    );
  });
}
