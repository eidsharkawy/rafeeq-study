import 'package:flutter/material.dart';
import 'package:just_audio/just_audio.dart';

import '../api.dart';
import '../prefs.dart';
import '../theme.dart';
import '../widgets.dart';
import 'progress.dart' show fmtScore;

/// «لوحة الشرف وتحدي العيلة»: ترتيب الأسبوع الحالي بنتيجة الأسبوع /100
/// (نفس حساب اللايف بالظبط — الترتيب جاهز من السيرفر)، تمييز المتصدر،
/// إعلان الفائز الصوتي بصوت Phonon (مع حالة pending)، وتحدي العيلة
/// الحالي بترتيبه وجائزته + اختيار البطل لجائزته بعد انتهاء الأسبوع.
class HonorScreen extends StatefulWidget {
  const HonorScreen({super.key, required this.api});

  final Api api;

  @override
  State<HonorScreen> createState() => _HonorScreenState();
}

class _HonorScreenState extends State<HonorScreen> {
  late Future<({Map<String, dynamic> honor, Map<String, dynamic> family})>
      _future;
  final AudioPlayer _player = AudioPlayer();
  bool _voiceBusy = false;
  bool _voicePending = false;
  bool _playing = false;
  bool _choosing = false;

  @override
  void initState() {
    super.initState();
    _future = _load();
    _player.playerStateStream.listen((s) {
      if (mounted) {
        setState(() => _playing =
            s.playing || s.processingState == ProcessingState.loading);
      }
    });
  }

  @override
  void dispose() {
    _player.dispose();
    super.dispose();
  }

  Future<({Map<String, dynamic> honor, Map<String, dynamic> family})>
      _load() async {
    final honor = await widget.api.honor();
    Map<String, dynamic> family = {};
    try {
      family = await widget.api.familyChallenge();
    } catch (_) {}
    return (honor: honor, family: family);
  }

  void _reload() => setState(() => _future = _load());

  Future<void> _playVoice() async {
    if (SoundGate.muted) {
      _snack('الصوت مكتوم من إعداداتك — شيل الكتم عشان تسمع الإعلان');
      return;
    }
    setState(() {
      _voiceBusy = true;
      _voicePending = false;
    });
    try {
      final prep = await widget.api.honorVoicePrepare();
      if (!prep.ready || prep.key == null) {
        if (mounted) {
          setState(() {
            _voiceBusy = false;
            _voicePending = true;
          });
        }
        return;
      }
      await _player.stop();
      await _player.setUrl(
        widget.api.honorVoiceUrl(prep.key!),
        headers: widget.api.imageHeaders(),
      );
      await _player.play();
      if (mounted) setState(() => _voiceBusy = false);
    } catch (e) {
      if (mounted) {
        setState(() => _voiceBusy = false);
        _snack('الصوت مش جاهز دلوقتي — حاول كمان شوية');
      }
    }
  }

  Future<void> _choose(String weekKey, String option) async {
    setState(() => _choosing = true);
    try {
      await widget.api.familyChoose(weekKey, option);
      _snack('اخترت جايزتك: $option 🎉');
      _reload();
    } catch (e) {
      _snack('$e');
    } finally {
      if (mounted) setState(() => _choosing = false);
    }
  }

  void _snack(String msg) {
    if (!mounted) return;
    ScaffoldMessenger.of(context)
        .showSnackBar(SnackBar(content: Text(msg)));
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('لوحة الشرف وتحدي العيلة')),
      body: FutureBuilder(
        future: _future,
        builder: (context, snap) {
          if (snap.connectionState == ConnectionState.waiting) {
            return ListView(
              padding: const EdgeInsets.all(RafiqTokens.s5),
              children: const [
                SkeletonCard(height: 120),
                SizedBox(height: RafiqTokens.s3),
                SkeletonCard(),
                SizedBox(height: RafiqTokens.s3),
                SkeletonCard(),
              ],
            );
          }
          if (snap.hasError) {
            return EmptyState(
              icon: Icons.cloud_off_rounded,
              title: 'تعذر تحميل لوحة الشرف',
              actionLabel: 'إعادة المحاولة',
              onAction: _reload,
            );
          }
          final honor = snap.data!.honor;
          final family = snap.data!.family;
          final children = (honor['children'] as List? ?? [])
              .whereType<Map>()
              .map((e) => Map<String, dynamic>.from(e))
              .toList();
          return RefreshIndicator(
            onRefresh: () async => _reload(),
            child: ListView(
              padding: const EdgeInsets.all(RafiqTokens.s5),
              children: [
                _voiceCard(context),
                const SectionHeader('ترتيب الأسبوع الحالي'),
                Text(
                  'الأسبوع من ${honor['weekFrom'] ?? ''} لـ ${honor['weekTo'] ?? ''} — الترتيب بنتيجة الأسبوع من ١٠٠',
                  style: Theme.of(context).textTheme.bodySmall?.copyWith(
                        color: Theme.of(context)
                            .colorScheme
                            .onSurface
                            .withOpacity(0.6),
                      ),
                ),
                const SizedBox(height: RafiqTokens.s3),
                if (children.isEmpty)
                  const EmptyState(
                    icon: Icons.emoji_events_outlined,
                    title: 'لسه مفيش ترتيب الأسبوع ده',
                    subtitle: 'أول ما حد يذاكر هيظهر الترتيب هنا',
                  )
                else
                  for (final row in children) _honorRow(context, row),
                if (family.isNotEmpty) ...[
                  const SectionHeader('تحدي العيلة الأسبوعي'),
                  _familySection(context, family),
                ],
                const SizedBox(height: RafiqTokens.s8),
              ],
            ),
          );
        },
      ),
    );
  }

  Widget _voiceCard(BuildContext context) {
    final theme = Theme.of(context);
    return Container(
      padding: const EdgeInsets.all(RafiqTokens.s4),
      decoration: BoxDecoration(
        gradient: RafiqTokens.sunGradient,
        borderRadius: BorderRadius.circular(RafiqTokens.rLg),
        boxShadow:
            RafiqTokens.softShadow(RafiqTokens.marigold, opacity: 0.3),
      ),
      child: Row(
        children: [
          const Icon(Icons.campaign_rounded, color: RafiqTokens.inkLight, size: 34),
          const SizedBox(width: RafiqTokens.s3),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'إعلان بطل الأسبوع بصوت رفيق',
                  style: TextStyle(
                    color: RafiqTokens.inkLight,
                    fontSize: 16.5,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                Text(
                  _voicePending
                      ? 'الصوت بيجهز بصوت Phonon الطبيعي — دوس تاني كمان شوية'
                      : 'اسمع مين بطل الأسبوع ده وليه',
                  style: TextStyle(
                    color: RafiqTokens.inkLight.withOpacity(0.85),
                    fontSize: 12.5,
                  ),
                ),
              ],
            ),
          ),
          FilledButton.icon(
            style: FilledButton.styleFrom(
              backgroundColor: RafiqTokens.inkLight,
              foregroundColor: RafiqTokens.cardYellow,
            ),
            onPressed: _voiceBusy ? null : _playVoice,
            icon: _voiceBusy
                ? const SizedBox(
                    width: 18,
                    height: 18,
                    child: CircularProgressIndicator(strokeWidth: 2.4),
                  )
                : Icon(_playing
                    ? Icons.graphic_eq_rounded
                    : Icons.play_arrow_rounded),
            label: Text(_voicePending ? 'حاول تاني' : 'شغّل'),
          ),
          if (theme.brightness == Brightness.dark) const SizedBox.shrink(),
        ],
      ),
    );
  }

  Widget _honorRow(BuildContext context, Map<String, dynamic> row) {
    final theme = Theme.of(context);
    final dark = theme.brightness == Brightness.dark;
    final child = row['child'] is Map
        ? Map<String, dynamic>.from(row['child'] as Map)
        : <String, dynamic>{};
    final leader = row['isLeader'] == true;
    final highlights = (row['highlights'] as List? ?? [])
        .map((e) => e.toString())
        .toList();
    return Container(
      margin: const EdgeInsets.only(bottom: RafiqTokens.s3),
      padding: const EdgeInsets.all(RafiqTokens.s4),
      decoration: BoxDecoration(
        color: dark ? RafiqTokens.surfaceDark : RafiqTokens.surfaceLight,
        borderRadius: BorderRadius.circular(RafiqTokens.rMd),
        boxShadow: RafiqTokens.cardShadow(dark),
        border: leader
            ? Border.all(color: RafiqTokens.marigold, width: 1.8)
            : null,
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Column(
            children: [
              CircleAvatar(
                radius: 27,
                backgroundColor: RafiqTokens.sunGradient.colors.first
                    .withOpacity(0.22),
                child: Text(
                  child['avatar']?.toString() ?? '⭐',
                  style: const TextStyle(fontSize: 24),
                ),
              ),
              const SizedBox(height: 4),
              Container(
                padding:
                    const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                decoration: BoxDecoration(
                  color: leader
                      ? RafiqTokens.marigold
                      : theme.colorScheme.onSurface.withOpacity(0.1),
                  borderRadius: BorderRadius.circular(99),
                ),
                child: Text(
                  '#${row['rank'] ?? ''}',
                  style: TextStyle(
                    color: leader ? Colors.white : null,
                    fontWeight: FontWeight.w800,
                    fontSize: 12.5,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(width: RafiqTokens.s3),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        child['name']?.toString() ?? '',
                        style: theme.textTheme.titleMedium,
                      ),
                    ),
                    if (leader)
                      const SoftChip(
                        label: 'بطل الأسبوع 👑',
                        color: RafiqTokens.marigold,
                      ),
                  ],
                ),
                const SizedBox(height: 2),
                Text(
                  'نتيجة الأسبوع: ${fmtScore((row['weekScore'] as num?) ?? 0)} من ١٠٠',
                  style: theme.textTheme.titleSmall?.copyWith(
                    color: RafiqTokens.teal,
                  ),
                ),
                Text(
                  'جاوب ${row['answered'] ?? 0} سؤال بدقة ${row['accuracy'] ?? 0}% • نشط ${row['activeDays'] ?? 0} أيام • سلسلة ${row['streak'] ?? 0} • مستوى ${row['level'] ?? 1}',
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: theme.colorScheme.onSurface.withOpacity(0.6),
                  ),
                ),
                if (highlights.isNotEmpty) ...[
                  const SizedBox(height: RafiqTokens.s2),
                  for (final h in highlights)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 2),
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text('✦ ',
                              style: TextStyle(color: RafiqTokens.marigold)),
                          Expanded(
                            child: Text(h, style: theme.textTheme.bodySmall),
                          ),
                        ],
                      ),
                    ),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _familySection(BuildContext context, Map<String, dynamic> family) {
    final theme = Theme.of(context);
    final me = family['me']?.toString();
    final current = family['current'] is Map
        ? Map<String, dynamic>.from(family['current'] as Map)
        : null;
    final previous = family['previous'] is Map
        ? Map<String, dynamic>.from(family['previous'] as Map)
        : null;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if ((family['formula_text']?.toString() ?? '').isNotEmpty)
          Padding(
            padding: const EdgeInsets.only(bottom: RafiqTokens.s3),
            child: Text(
              family['formula_text'].toString(),
              style: theme.textTheme.bodySmall?.copyWith(
                color: theme.colorScheme.onSurface.withOpacity(0.6),
              ),
            ),
          ),
        if (family['days_left'] != null)
          Padding(
            padding: const EdgeInsets.only(bottom: RafiqTokens.s3),
            child: SoftChip(
              label: family['is_friday'] == true
                  ? 'النهارده الجمعة — يوم راحة'
                  : 'فاضل ${family['days_left']} أيام على نهاية الأسبوع',
              color: RafiqTokens.cobalt,
              icon: Icons.schedule_rounded,
            ),
          ),
        if (current != null) _standings(context, current, me, 'الأسبوع الحالي'),
        if (previous != null && previous['finished'] == true) ...[
          const SizedBox(height: RafiqTokens.s4),
          Text('الأسبوع اللي فات', style: theme.textTheme.titleMedium),
          const SizedBox(height: RafiqTokens.s2),
          _standings(context, previous, me, 'الأسبوع اللي فات'),
          _prizeChooser(context, previous, me),
        ],
      ],
    );
  }

  Widget _standings(
    BuildContext context,
    Map<String, dynamic> week,
    String? me,
    String label,
  ) {
    final theme = Theme.of(context);
    final dark = theme.brightness == Brightness.dark;
    final standings = (week['standings'] as List? ?? [])
        .whereType<Map>()
        .map((e) => Map<String, dynamic>.from(e))
        .toList();
    if (standings.isEmpty) {
      return Text('مفيش ترتيب لسه في $label',
          style: theme.textTheme.bodyMedium);
    }
    return Column(
      children: [
        for (final s in standings)
          Container(
            margin: const EdgeInsets.only(bottom: RafiqTokens.s2),
            padding: const EdgeInsets.all(RafiqTokens.s3),
            decoration: BoxDecoration(
              color:
                  dark ? RafiqTokens.surfaceDark : RafiqTokens.surfaceLight,
              borderRadius: BorderRadius.circular(RafiqTokens.rMd),
              boxShadow: RafiqTokens.cardShadow(dark),
              border: s['id']?.toString() == me
                  ? Border.all(color: RafiqTokens.teal, width: 1.5)
                  : s['is_leader'] == true
                      ? Border.all(
                          color: RafiqTokens.marigold.withOpacity(0.7))
                      : null,
            ),
            child: Row(
              children: [
                Text(
                  '#${s['rank'] ?? ''}',
                  style: theme.textTheme.titleMedium?.copyWith(
                    color: RafiqTokens.terracotta,
                  ),
                ),
                const SizedBox(width: RafiqTokens.s3),
                CircleAvatar(
                  backgroundColor:
                      RafiqTokens.teal.withOpacity(0.14),
                  child: Text(s['avatar']?.toString() ?? '⭐'),
                ),
                const SizedBox(width: RafiqTokens.s3),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        '${s['name'] ?? ''}${s['id']?.toString() == me ? ' (أنت)' : ''}${s['is_winner'] == true ? ' 👑' : ''}',
                        style: theme.textTheme.titleSmall,
                      ),
                      Text(
                        'النهارده: ${fmtScore((s['today_points'] as num?) ?? 0)} نقطة • جاوب ${s['answered'] ?? 0} (${s['correct'] ?? 0} صح) • نشط ${s['active_days'] ?? 0} أيام',
                        style: theme.textTheme.bodySmall?.copyWith(
                          color:
                              theme.colorScheme.onSurface.withOpacity(0.6),
                          fontSize: 11.5,
                        ),
                      ),
                    ],
                  ),
                ),
                Text(
                  '${fmtScore((s['score'] as num?) ?? 0)} / ١٠٠',
                  style: theme.textTheme.titleMedium?.copyWith(
                    color: RafiqTokens.teal,
                    fontWeight: FontWeight.w800,
                  ),
                ),
              ],
            ),
          ),
      ],
    );
  }

  Widget _prizeChooser(
    BuildContext context,
    Map<String, dynamic> previous,
    String? me,
  ) {
    final winners = (previous['winner_ids'] as List? ?? [])
        .map((e) => e.toString())
        .toList();
    final prize = previous['prize'] is Map
        ? Map<String, dynamic>.from(previous['prize'] as Map)
        : <String, dynamic>{};
    final options = (prize['options'] as List? ?? [])
        .map((e) => e.toString())
        .toList();
    final choices = (prize['choices'] as List? ?? [])
        .whereType<Map>()
        .map((e) => Map<String, dynamic>.from(e))
        .toList();
    Map<String, dynamic>? myChoice;
    for (final c in choices) {
      if (c['child_id']?.toString() == me) {
        myChoice = c;
        break;
      }
    }
    final winnerNames = (previous['standings'] as List? ?? [])
        .whereType<Map>()
        .where((s) => winners.contains(s['id']?.toString()))
        .map((s) => s['name'].toString())
        .join(' و');
    return Container(
      margin: const EdgeInsets.only(top: RafiqTokens.s3),
      padding: const EdgeInsets.all(RafiqTokens.s4),
      decoration: BoxDecoration(
        gradient: RafiqTokens.sunGradient,
        borderRadius: BorderRadius.circular(RafiqTokens.rMd),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            winners.isEmpty
                ? 'أسبوع فات من غير بطل'
                : 'بطل الأسبوع اللي فات: $winnerNames 👑',
            style: const TextStyle(
              color: RafiqTokens.inkLight,
              fontSize: 16,
              fontWeight: FontWeight.w800,
            ),
          ),
          const SizedBox(height: RafiqTokens.s2),
          if (myChoice != null)
            Text(
              'اخترت جايزتك: ${myChoice['option']} — ${myChoice['delivered_at'] != null ? 'اتسلمت ✓' : 'لسه هتتسلم'}',
              style: const TextStyle(color: RafiqTokens.inkLight, fontSize: 13.5),
            )
          else if (me != null && winners.contains(me) && options.isNotEmpty) ...[
            const Text(
              'إنت البطل! اختار جايزتك (اختيار واحد نهائي):',
              style: TextStyle(color: RafiqTokens.inkLight, fontSize: 13.5),
            ),
            const SizedBox(height: RafiqTokens.s2),
            Wrap(
              spacing: RafiqTokens.s2,
              runSpacing: RafiqTokens.s2,
              children: [
                for (final opt in options)
                  ActionChip(
                    label: Text(opt),
                    onPressed: _choosing
                        ? null
                        : () => _choose(
                              previous['week_key'].toString(),
                              opt,
                            ),
                  ),
              ],
            ),
          ] else if (choices.isNotEmpty)
            for (final c in choices)
              Text(
                'جايزة مختارة: ${c['option']}${c['delivered_at'] != null ? ' — اتسلمت ✓' : ''}',
                style: const TextStyle(color: RafiqTokens.inkLight, fontSize: 13),
              )
          else if (options.isNotEmpty)
            Text(
              'جوائز الأسبوع: ${options.join(' • ')}',
              style: const TextStyle(color: RafiqTokens.inkLight, fontSize: 13),
            ),
        ],
      ),
    );
  }
}
