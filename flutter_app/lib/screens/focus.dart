import 'dart:async';

import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../api.dart';
import '../theme.dart';
import '../widgets.dart';

/// «مؤقت التركيز»: جلسة 15 أو 25 دقيقة من `/api/learn/focus-timer`.
/// البدء والإنهاء خادميين، والإنهاء متحقق زمنيًا من السيرفر (مفيش إنهاء
/// مبكر) — المؤقت هنا للعرض بس. الجلسة بتتحفظ محليًا عشان تعيش لو
/// التطبيق اتقفل وتتكمّل بعد الفتح. مفيش ربط خادمي بدرس معين (زي الويب).
class FocusTimerScreen extends StatefulWidget {
  const FocusTimerScreen({super.key, required this.api});

  final Api api;

  @override
  State<FocusTimerScreen> createState() => _FocusTimerScreenState();
}

class _FocusTimerScreenState extends State<FocusTimerScreen> {
  Map<String, dynamic>? _stats;
  bool _loading = true;
  String? _sessionId;
  int _plannedMin = 0;
  DateTime? _startedAt;
  Timer? _ticker;
  int _remainSec = 0;
  bool _busy = false;
  String _note = '';

  static const _kSession = 'focus_session_id';
  static const _kStart = 'focus_started_at';
  static const _kMinutes = 'focus_planned_min';

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _ticker?.cancel();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final stats = await widget.api.focusStats();
      if (mounted) setState(() => _stats = stats);
    } catch (_) {}
    final sp = await SharedPreferences.getInstance();
    final sid = sp.getString(_kSession);
    final startMs = sp.getInt(_kStart);
    final mins = sp.getInt(_kMinutes);
    if (sid != null && startMs != null && mins != null) {
      _sessionId = sid;
      _plannedMin = mins;
      _startedAt = DateTime.fromMillisecondsSinceEpoch(startMs);
      _updateRemain();
      _startTicker();
    }
    if (mounted) setState(() => _loading = false);
  }

  void _updateRemain() {
    if (_startedAt == null) return;
    final elapsed = DateTime.now().difference(_startedAt!).inSeconds;
    _remainSec = _plannedMin * 60 - elapsed;
    if (_remainSec < 0) _remainSec = 0;
  }

  void _startTicker() {
    _ticker?.cancel();
    _ticker = Timer.periodic(const Duration(seconds: 1), (_) {
      if (!mounted) return;
      setState(_updateRemain);
    });
  }

  Future<void> _start(int minutes) async {
    setState(() => _busy = true);
    try {
      final res = await widget.api.focusCall({
        'action': 'start',
        'minutes': minutes,
      });
      final session = res['session'] is Map
          ? Map<String, dynamic>.from(res['session'] as Map)
          : <String, dynamic>{};
      final sid = session['id']?.toString();
      if (sid == null) throw ApiException(0, 'رد غير متوقع من السيرفر');
      final now = DateTime.now();
      final sp = await SharedPreferences.getInstance();
      await sp.setString(_kSession, sid);
      await sp.setInt(_kStart, now.millisecondsSinceEpoch);
      await sp.setInt(_kMinutes, minutes);
      if (!mounted) return;
      setState(() {
        _sessionId = sid;
        _plannedMin = minutes;
        _startedAt = now;
        _note = '';
        _busy = false;
      });
      _updateRemain();
      _startTicker();
    } catch (e) {
      if (!mounted) return;
      setState(() => _busy = false);
      _snack('$e');
    }
  }

  Future<void> _complete() async {
    if (_sessionId == null) return;
    setState(() => _busy = true);
    try {
      final res = await widget.api.focusCall({
        'action': 'complete',
        'sessionId': _sessionId,
      });
      final sp = await SharedPreferences.getInstance();
      await sp.remove(_kSession);
      await sp.remove(_kStart);
      await sp.remove(_kMinutes);
      _ticker?.cancel();
      if (!mounted) return;
      setState(() {
        _sessionId = null;
        _startedAt = null;
        _busy = false;
        _note = res['already'] == true
            ? 'الجلسة دي اتحسبت قبل كده'
            : 'برافو! خلصت جلسة تركيز وكسبت +${res['xp'] ?? 0} XP 🎉';
        final stats = res['stats'];
        if (stats is Map) _stats = Map<String, dynamic>.from(stats);
      });
    } catch (e) {
      if (!mounted) return;
      setState(() => _busy = false);
      // السيرفر بيرفض الإنهاء المبكر برسالة واضحة — بنعرضها زي ما هي.
      _snack(e is ApiException
          ? (e.message ?? 'لسه وقت التركيز ما خلصش')
          : 'لسه وقت التركيز ما خلصش');
    }
  }

  void _snack(String msg) {
    ScaffoldMessenger.of(context)
        .showSnackBar(SnackBar(content: Text(msg)));
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    if (_loading) {
      return Scaffold(
        appBar: AppBar(title: const Text('مؤقت التركيز')),
        body: const Center(child: CircularProgressIndicator()),
      );
    }
    final running = _sessionId != null;
    return Scaffold(
      appBar: AppBar(title: const Text('مؤقت التركيز')),
      body: ListView(
        padding: const EdgeInsets.all(RafiqTokens.s5),
        children: [
          if (_stats != null) _statsRow(context),
          const SizedBox(height: RafiqTokens.s6),
          if (!running) ...[
            Center(
              child: Column(
                children: [
                  Container(
                    width: 110,
                    height: 110,
                    decoration: const BoxDecoration(
                      gradient: RafiqTokens.tealGradient,
                      shape: BoxShape.circle,
                    ),
                    child: const Icon(Icons.timer_rounded,
                        color: RafiqTokens.onCardTeal, size: 52),
                  ),
                  const SizedBox(height: RafiqTokens.s5),
                  Text(
                    'اختار مدة تركيزك وابدأ — اقفل الموبايل وركّز في مذاكرتك، ولما الوقت يخلص دوس إنهاء عشان تاخد XP',
                    style: theme.textTheme.bodyLarge,
                    textAlign: TextAlign.center,
                  ),
                ],
              ),
            ),
            const SizedBox(height: RafiqTokens.s6),
            Row(
              children: [
                Expanded(
                  child: GradientButton(
                    label: '١٥ دقيقة (+10 XP)',
                    busy: _busy,
                    onPressed: () => _start(15),
                    gradient: RafiqTokens.tealGradient,
                  ),
                ),
                const SizedBox(width: RafiqTokens.s3),
                Expanded(
                  child: GradientButton(
                    label: '٢٥ دقيقة (+15 XP)',
                    busy: _busy,
                    onPressed: () => _start(25),
                  ),
                ),
              ],
            ),
          ] else ...[
            Center(
              child: Column(
                children: [
                  SizedBox(
                    width: 210,
                    height: 210,
                    child: Stack(
                      alignment: Alignment.center,
                      children: [
                        CircularProgressIndicator(
                          value: _plannedMin == 0
                              ? 0
                              : 1 - _remainSec / (_plannedMin * 60),
                          strokeWidth: 13,
                          backgroundColor:
                              RafiqTokens.teal.withOpacity(0.13),
                          valueColor: const AlwaysStoppedAnimation(
                              RafiqTokens.teal),
                          strokeCap: StrokeCap.round,
                        ),
                        Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Text(
                              '${(_remainSec ~/ 60).toString().padLeft(2, '0')}:${(_remainSec % 60).toString().padLeft(2, '0')}',
                              style: theme.textTheme.displaySmall,
                              textDirection: TextDirection.ltr,
                            ),
                            Text(
                              _remainSec > 0
                                  ? 'فاضل على نهاية التركيز'
                                  : 'الوقت خلص! دوس إنهاء',
                              style: theme.textTheme.bodyMedium,
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: RafiqTokens.s6),
                  GradientButton(
                    label: 'إنهاء الجلسة وحفظ النتيجة',
                    icon: Icons.check_circle_rounded,
                    busy: _busy,
                    onPressed: _complete,
                    gradient: RafiqTokens.tealGradient,
                  ),
                  const SizedBox(height: RafiqTokens.s3),
                  Text(
                    'الإنهاء قبل ما الوقت يخلص السيرفر بيرفضه — دي قاعدة التركيز',
                    style: theme.textTheme.bodySmall?.copyWith(
                      color: theme.colorScheme.onSurface.withOpacity(0.6),
                    ),
                    textAlign: TextAlign.center,
                  ),
                ],
              ),
            ),
          ],
          if (_note.isNotEmpty) ...[
            const SizedBox(height: RafiqTokens.s5),
            Container(
              padding: const EdgeInsets.all(RafiqTokens.s4),
              decoration: BoxDecoration(
                color: RafiqTokens.success.withOpacity(0.12),
                borderRadius: BorderRadius.circular(RafiqTokens.rMd),
              ),
              child: Text(_note, style: theme.textTheme.titleSmall),
            ),
          ],
          const SizedBox(height: RafiqTokens.s8),
        ],
      ),
    );
  }

  Widget _statsRow(BuildContext context) {
    final theme = Theme.of(context);
    final dark = theme.brightness == Brightness.dark;
    final s = _stats!;
    Widget cell(String v, String l, IconData i, Color c) => Column(
          children: [
            Icon(i, color: c, size: 24),
            const SizedBox(height: RafiqTokens.s1),
            Text(v, style: theme.textTheme.titleMedium),
            Text(l,
                style: theme.textTheme.bodySmall?.copyWith(
                  color: theme.colorScheme.onSurface.withOpacity(0.6),
                )),
          ],
        );
    return Container(
      padding: const EdgeInsets.symmetric(vertical: RafiqTokens.s4),
      decoration: BoxDecoration(
        color: dark ? RafiqTokens.surfaceDark : RafiqTokens.surfaceLight,
        borderRadius: BorderRadius.circular(RafiqTokens.rMd),
        boxShadow: RafiqTokens.cardShadow(dark),
      border: RafiqTokens.inkBorder(dark),
      ),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceEvenly,
        children: [
          cell('${(s['todayCount'] as num?)?.toInt() ?? 0}', 'جلسات النهارده',
              Icons.today_rounded, RafiqTokens.terracotta),
          cell('${(s['todayMinutes'] as num?)?.toInt() ?? 0}',
              'دقايق النهارده', Icons.timer_rounded, RafiqTokens.teal),
          cell('${(s['totalCount'] as num?)?.toInt() ?? 0}', 'جلسات من الأول',
              Icons.history_rounded, RafiqTokens.cobalt),
          cell('${(s['totalMinutes'] as num?)?.toInt() ?? 0}', 'دقيقة من الأول',
              Icons.hourglass_full_rounded, RafiqTokens.plum),
        ],
      ),
    );
  }
}
