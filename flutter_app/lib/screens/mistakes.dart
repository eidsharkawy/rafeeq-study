import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:just_audio/just_audio.dart';

import '../api.dart';
import '../prefs.dart';
import '../subject_names.dart';
import '../theme.dart';
import '../widgets.dart';
import 'session_parts.dart';

/// تجميع عناصر بنك الأخطاء حسب المادة (للاختبار والعرض).
Map<String, List<Map<String, dynamic>>> groupMistakesBySubject(
  List<Map<String, dynamic>> items,
) {
  final out = <String, List<Map<String, dynamic>>>{};
  for (final item in items) {
    final key = subjectShortName({
      'name': item['subject_name']?.toString() ?? '',
      'subject_type': item['subject_type']?.toString() ?? 'other',
    });
    out.putIfAbsent(key, () => []).add(item);
  }
  return out;
}

/// بنك الأخطاء: دفتر أخطاء الطالب الحي من /api/learn/mistakes، متصنف
/// حسب المادة والدرس، وتدريب التصحيح بيحكم خادميًا وينعكس على البنك
/// (العنصر بيتم إتقانه بعد سلسلة صح، وبيطلع من المفتوح).
class MistakesTab extends StatefulWidget {
  const MistakesTab({super.key, required this.api});

  final Api api;

  @override
  State<MistakesTab> createState() => _MistakesTabState();
}

class _MistakesTabState extends State<MistakesTab> {
  late Future<Map<String, dynamic>> _future;

  @override
  void initState() {
    super.initState();
    _future = widget.api.mistakes();
  }

  void _reload() => setState(() => _future = widget.api.mistakes());

  Future<void> _startTraining(List<Map<String, dynamic>> open) async {
    final changed = await Navigator.of(context).push<bool>(
      MaterialPageRoute(
        builder: (_) => MistakeSessionScreen(api: widget.api, items: open),
      ),
    );
    if (changed == true && mounted) _reload();
  }

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      child: FutureBuilder<Map<String, dynamic>>(
        future: _future,
        builder: (context, snap) {
          if (snap.connectionState == ConnectionState.waiting) {
            return ListView(
              padding: const EdgeInsets.all(RafiqTokens.s5),
              children: const [
                SkeletonCard(height: 130),
                SizedBox(height: RafiqTokens.s4),
                SkeletonCard(height: 76),
                SizedBox(height: RafiqTokens.s3),
                SkeletonCard(height: 76),
              ],
            );
          }
          if (snap.hasError) {
            return EmptyState(
              icon: Icons.cloud_off_rounded,
              title: 'تعذر تحميل بنك الأخطاء',
              actionLabel: 'إعادة المحاولة',
              onAction: _reload,
            );
          }
          final data = snap.data ?? {};
          final open = (data['open'] as List? ?? [])
              .whereType<Map>()
              .map((e) => Map<String, dynamic>.from(e))
              .toList();
          final mastered = (data['mastered'] as List? ?? [])
              .whereType<Map>()
              .map((e) => Map<String, dynamic>.from(e))
              .toList();
          final openCount =
              (data['openCount'] as num?)?.toInt() ?? open.length;
          final masteredCount =
              (data['masteredCount'] as num?)?.toInt() ?? mastered.length;
          final recovery = data['recovery'] is Map
              ? Map<String, dynamic>.from(data['recovery'] as Map)
              : null;
          final pendingPoints =
              (recovery?['pendingPoints'] as num?)?.toInt() ?? 0;
          final theme = Theme.of(context);
          final dark = theme.brightness == Brightness.dark;

          if (open.isEmpty && mastered.isEmpty) {
            return const EmptyState(
              icon: Icons.celebration_rounded,
              title: 'بنك أخطائك فاضي',
              subtitle: 'أي سؤال هتغلط فيه هيظهر هنا عشان تصلحه وتتقنه',
            );
          }

          final groups = groupMistakesBySubject(open);
          return RefreshIndicator(
            onRefresh: () async => _reload(),
            child: ListView(
              padding: const EdgeInsets.all(RafiqTokens.s5),
              children: [
                Container(
                  padding: const EdgeInsets.all(RafiqTokens.s6),
                  decoration: BoxDecoration(
                    gradient: const LinearGradient(
                      colors: [RafiqTokens.danger, RafiqTokens.ember],
                    ),
                    borderRadius: BorderRadius.circular(RafiqTokens.rLg),
                    boxShadow: RafiqTokens.cardShadow(dark),
                  border: RafiqTokens.inkBorder(dark),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          const Icon(Icons.fact_check_rounded,
                              color: Colors.white, size: 30),
                          const SizedBox(width: RafiqTokens.s3),
                          Text(
                            'بنك الأخطاء',
                            style: theme.textTheme.headlineSmall
                                ?.copyWith(color: Colors.white),
                          ),
                        ],
                      ),
                      const SizedBox(height: RafiqTokens.s3),
                      Text(
                        openCount == 0
                            ? 'أتقنت كل أخطائك — شغل ممتاز!'
                            : 'عندك $openCount سؤال محتاج تصحيح، وأتقنت $masteredCount قبل كده',
                        style: theme.textTheme.bodyLarge
                            ?.copyWith(color: Colors.white.withOpacity(0.92)),
                      ),
                      if (pendingPoints > 0) ...[
                        const SizedBox(height: RafiqTokens.s2),
                        SoftChip(
                          label: '$pendingPoints نقطة مستنية ترجع لك بالتصحيح',
                          color: Colors.white,
                          icon: Icons.star_rounded,
                        ),
                      ],
                    ],
                  ),
                ),
                const SizedBox(height: RafiqTokens.s5),
                if (open.isNotEmpty)
                  GradientButton(
                    label: 'ابدأ تدريب التصحيح ($openCount سؤال)',
                    icon: Icons.play_arrow_rounded,
                    gradient: const LinearGradient(
                      colors: [RafiqTokens.danger, RafiqTokens.ember],
                    ),
                    onPressed: () => _startTraining(open),
                  ),
                for (final entry in groups.entries) ...[
                  SectionHeader(entry.key),
                  for (final item in entry.value) ...[
                    _MistakeRow(item: item),
                    const SizedBox(height: RafiqTokens.s2),
                  ],
                ],
                if (mastered.isNotEmpty) ...[
                  SectionHeader('أتقنتها ($masteredCount)'),
                  for (final item in mastered) ...[
                    _MistakeRow(item: item, mastered: true),
                    const SizedBox(height: RafiqTokens.s2),
                  ],
                ],
                const SizedBox(height: RafiqTokens.s4),
              ],
            ),
          );
        },
      ),
    );
  }
}

class _MistakeRow extends StatelessWidget {
  const _MistakeRow({required this.item, this.mastered = false});

  final Map<String, dynamic> item;
  final bool mastered;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final dark = theme.brightness == Brightness.dark;
    final q = item['question'] is Map
        ? Map<String, dynamic>.from(item['question'] as Map)
        : const <String, dynamic>{};
    final prompt = q['prompt']?.toString() ?? '';
    final lesson = item['lesson_name']?.toString() ?? '';
    final wrong = (item['wrong_count'] as num?)?.toInt() ?? 0;
    return Container(
      padding: const EdgeInsets.all(RafiqTokens.s4),
      decoration: BoxDecoration(
        color: dark ? RafiqTokens.surfaceDark : Colors.white,
        borderRadius: BorderRadius.circular(RafiqTokens.rMd),
        boxShadow: RafiqTokens.cardShadow(dark),
      border: RafiqTokens.inkBorder(dark),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(
            mastered
                ? Icons.check_circle_rounded
                : Icons.error_outline_rounded,
            color: mastered ? RafiqTokens.success : RafiqTokens.danger,
          ),
          const SizedBox(width: RafiqTokens.s3),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  prompt,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: theme.textTheme.bodyLarge,
                ),
                const SizedBox(height: RafiqTokens.s1),
                Wrap(
                  spacing: RafiqTokens.s2,
                  children: [
                    if (lesson.isNotEmpty)
                      Text(lesson, style: theme.textTheme.bodySmall),
                    if (!mastered && wrong > 0)
                      SoftChip(
                        label: 'غلطت فيه $wrong مرة',
                        color: RafiqTokens.danger,
                        icon: Icons.replay_rounded,
                      ),
                    if (mastered)
                      const SoftChip(
                        label: 'تم إتقانه',
                        color: RafiqTokens.success,
                        icon: Icons.verified_rounded,
                      ),
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

// ---------------------------------------------------------------------------

/// جلسة تدريب التصحيح: أسئلة البنك المفتوحة واحد واحد، الحكم خادمي
/// من /api/learn/mistakes، والحالة الجديدة (لسه مفتوح/اتقن) بتتعرض
/// بعد كل إجابة وبتتعكس على البنك أول ما نرجع.
class MistakeSessionScreen extends StatefulWidget {
  const MistakeSessionScreen({
    super.key,
    required this.api,
    required this.items,
  });

  final Api api;
  final List<Map<String, dynamic>> items;

  @override
  State<MistakeSessionScreen> createState() => _MistakeSessionScreenState();
}

class _MistakeSessionScreenState extends State<MistakeSessionScreen> {
  final AudioPlayer _player = AudioPlayer();
  int _index = 0;
  String? _selected;
  final TextEditingController _fillCtrl = TextEditingController();
  bool _checking = false;
  bool? _correct;
  String _correctAnswer = '';
  String _status = '';
  int _recovered = 0;
  int _score = 0;
  bool _finished = false;
  bool _speaking = false;
  bool _changed = false;

  Map<String, dynamic> get _item => widget.items[_index];
  Map<String, dynamic> get _q => _item['question'] is Map
      ? Map<String, dynamic>.from(_item['question'] as Map)
      : const <String, dynamic>{};
  List<String> get _options {
    final raw = _q['options'];
    if (raw is List) return raw.map((e) => e.toString()).toList();
    return [];
  }

  bool get _isFill => _options.isEmpty;
  String get _explanation => _item['explanation_ar']?.toString() ?? '';

  @override
  void initState() {
    super.initState();
    _player.playerStateStream.listen((s) {
      if (mounted) {
        setState(() =>
            _speaking = s.playing || s.processingState == ProcessingState.loading);
      }
    });
  }

  @override
  void dispose() {
    _player.dispose();
    _fillCtrl.dispose();
    super.dispose();
  }

  Future<void> _speak() async {
    if (SoundGate.muted) return;
    final prompt = _q['prompt']?.toString() ?? '';
    if (prompt.isEmpty) return;
    try {
      await _player.stop();
      await _player.setUrl(widget.api.ttsUrl(prompt));
      await _player.play();
    } catch (_) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('الصوت غير متاح الآن، حاول بعد قليل')),
      );
    }
  }

  Future<void> _submit() async {
    final answer = _isFill ? _fillCtrl.text.trim() : _selected;
    if (answer == null || answer.isEmpty || _checking || _correct != null) {
      return;
    }
    setState(() => _checking = true);
    try {
      final res = await widget.api.mistakeAnswer(
        _item['question_id'].toString(),
        answer,
      );
      if (!mounted) return;
      _changed = true;
      setState(() {
        _checking = false;
        _correct = res.correct;
        _correctAnswer = res.correctAnswer;
        _status = res.status;
        _recovered += res.recoveredPoints;
        if (res.correct) _score++;
      });
      HapticFeedback.lightImpact();
    } catch (e) {
      if (!mounted) return;
      setState(() => _checking = false);
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(e.toString())));
    }
  }

  void _next() {
    if (_index + 1 >= widget.items.length) {
      setState(() => _finished = true);
    } else {
      setState(() {
        _index++;
        _selected = null;
        _fillCtrl.clear();
        _correct = null;
        _correctAnswer = '';
        _status = '';
      });
      _player.stop();
    }
  }

  @override
  Widget build(BuildContext context) {
    return PopScope(
      canPop: _finished,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) Navigator.of(context).pop(_changed);
      },
      child: Scaffold(
        appBar: AppBar(
          title: const Text('تدريب التصحيح'),
          actions: [
            if (!_finished)
              Padding(
                padding:
                    const EdgeInsetsDirectional.only(end: RafiqTokens.s4),
                child: Center(
                  child: SoftChip(
                    label: '${_index + 1} / ${widget.items.length}',
                    color: RafiqTokens.danger,
                    icon: Icons.fact_check_rounded,
                  ),
                ),
              ),
          ],
        ),
        body: _finished ? _finishView() : _questionView(),
      ),
    );
  }

  Widget _questionView() {
    final theme = Theme.of(context);
    final dark = theme.brightness == Brightness.dark;
    final subject = subjectShortName({
      'name': _item['subject_name']?.toString() ?? '',
      'subject_type': _item['subject_type']?.toString() ?? 'other',
    });
    final lesson = _item['lesson_name']?.toString() ?? '';
    return ListView(
      padding: const EdgeInsets.fromLTRB(
        RafiqTokens.s5,
        RafiqTokens.s3,
        RafiqTokens.s5,
        RafiqTokens.s8,
      ),
      children: [
        SessionProgress(
          index: _index,
          total: widget.items.length,
          answeredCurrent: _correct != null,
        ),
        const SizedBox(height: RafiqTokens.s5),
        AnimatedSwitcher(
          duration: const Duration(milliseconds: 280),
          child: Container(
            key: ValueKey(_index),
            padding: const EdgeInsets.all(RafiqTokens.s6),
            decoration: BoxDecoration(
              color: dark ? RafiqTokens.surfaceDark : Colors.white,
              borderRadius: BorderRadius.circular(RafiqTokens.rLg),
              boxShadow: RafiqTokens.cardShadow(dark),
            border: RafiqTokens.inkBorder(dark),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Wrap(
                  spacing: RafiqTokens.s2,
                  children: [
                    SoftChip(
                      label: subject,
                      color: RafiqTokens.terracotta,
                      icon: Icons.menu_book_rounded,
                    ),
                    if (lesson.isNotEmpty)
                      SoftChip(
                        label: lesson,
                        color: RafiqTokens.teal,
                        icon: Icons.folder_rounded,
                      ),
                  ],
                ),
                const SizedBox(height: RafiqTokens.s4),
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(
                      child: Text(
                        _q['prompt']?.toString() ?? '',
                        style: theme.textTheme.headlineSmall
                            ?.copyWith(height: 1.5),
                      ),
                    ),
                    const SizedBox(width: RafiqTokens.s2),
                    _speakButton(),
                  ],
                ),
                const SizedBox(height: RafiqTokens.s6),
                if (_isFill)
                  TextField(
                    controller: _fillCtrl,
                    enabled: _correct == null,
                    decoration: const InputDecoration(
                      labelText: 'اكتب إجابتك هنا',
                      prefixIcon: Icon(Icons.edit_rounded),
                    ),
                    onSubmitted: (_) => _submit(),
                  )
                else
                  for (final opt in _options) ...[
                    AnswerOptionTile(
                      label: opt,
                      selected: _selected == opt,
                      answered: _correct != null,
                      isRight: _correct != null && opt == _correctAnswer,
                      isWrongPick: _correct == false && _selected == opt,
                      onTap: _correct != null
                          ? null
                          : () {
                              setState(() => _selected = opt);
                              HapticFeedback.selectionClick();
                            },
                    ),
                    const SizedBox(height: RafiqTokens.s3),
                  ],
              ],
            ),
          ),
        ),
        AnimatedSize(
          duration: const Duration(milliseconds: 300),
          alignment: Alignment.topCenter,
          child: _correct == null
              ? const SizedBox.shrink()
              : Column(
                  children: [
                    AnswerFeedback(
                      correct: _correct!,
                      correctAnswer: _correctAnswer,
                      explanation: _explanation,
                    ),
                    if (_correct == true && _status == 'mastered') ...[
                      const SizedBox(height: RafiqTokens.s3),
                      const SoftChip(
                        label: 'أتقنت السؤال ده وطلع من بنك الأخطاء',
                        color: RafiqTokens.success,
                        icon: Icons.verified_rounded,
                      ),
                    ],
                  ],
                ),
        ),
        const SizedBox(height: RafiqTokens.s5),
        if (_correct == null)
          GradientButton(
            label: 'تأكيد الإجابة',
            icon: Icons.check_rounded,
            busy: _checking,
            gradient: const LinearGradient(
              colors: [RafiqTokens.danger, RafiqTokens.ember],
            ),
            onPressed: _checking ? null : _submit,
          )
        else
          GradientButton(
            label: _index + 1 >= widget.items.length
                ? 'إنهاء وعرض النتيجة'
                : 'السؤال التالي',
            icon: Icons.arrow_back_rounded,
            onPressed: _next,
          ),
      ],
    );
  }

  Widget _speakButton() {
    return Material(
      color: RafiqTokens.marigold.withOpacity(0.15),
      shape: const CircleBorder(),
      child: InkWell(
        customBorder: const CircleBorder(),
        onTap: _speak,
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Icon(
            _speaking ? Icons.graphic_eq_rounded : Icons.volume_up_rounded,
            color: const Color(0xFFA66F00),
            size: 24,
          ),
        ),
      ),
    );
  }

  Widget _finishView() {
    final theme = Theme.of(context);
    final total = widget.items.length;
    final pct = total == 0 ? 0 : (_score / total * 100).round();
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(RafiqTokens.s6),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 110,
              height: 110,
              decoration: const BoxDecoration(
                gradient: RafiqTokens.sunGradient,
                shape: BoxShape.circle,
              ),
              child: const Icon(Icons.emoji_events_rounded,
                  color: RafiqTokens.inkLight, size: 54),
            ),
            const SizedBox(height: RafiqTokens.s6),
            Text('خلص تدريب التصحيح', style: theme.textTheme.headlineMedium),
            const SizedBox(height: RafiqTokens.s2),
            Text(
              'صححت $_score من $total أسئلة ($pct%)',
              style: theme.textTheme.bodyLarge,
            ),
            if (_recovered > 0) ...[
              const SizedBox(height: RafiqTokens.s2),
              SoftChip(
                label: 'رجع لك $_recovered نقطة',
                color: RafiqTokens.marigold,
                icon: Icons.star_rounded,
              ),
            ],
            const SizedBox(height: RafiqTokens.s8),
            GradientButton(
              label: 'رجوع لبنك الأخطاء',
              icon: Icons.arrow_back_rounded,
              onPressed: () => Navigator.of(context).pop(true),
            ),
          ],
        ),
      ),
    );
  }
}
