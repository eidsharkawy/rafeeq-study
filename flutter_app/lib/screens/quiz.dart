import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:just_audio/just_audio.dart';

import '../api.dart';
import '../prefs.dart';
import '../theme.dart';
import '../widgets.dart';

/// شاشة سؤال كاملة: سؤال من دروس الطالب الفعلية، اختيارات لمسية كبيرة،
/// تصحيح خادمي، شرح بعد الإجابة، وسماع السؤال بصوت Phonon من نفس
/// endpoint اللايف عبر مشغّل ميديا قياسي (just_audio).
class QuizScreen extends StatefulWidget {
  const QuizScreen({
    super.key,
    required this.api,
    required this.folderId,
    required this.title,
    this.preloaded,
  });

  final Api api;
  final String folderId;
  final String title;
  final List<Map<String, dynamic>>? preloaded;

  @override
  State<QuizScreen> createState() => _QuizScreenState();
}

class _QuizScreenState extends State<QuizScreen> {
  final AudioPlayer _player = AudioPlayer();
  List<Map<String, dynamic>> _questions = [];
  bool _loading = true;
  String? _loadError;

  int _index = 0;
  String? _selected;
  final TextEditingController _fillCtrl = TextEditingController();
  bool _checking = false;
  bool? _correct;
  String _correctAnswer = '';
  String _explanation = '';
  int _score = 0;
  bool _finished = false;
  bool _speaking = false;
  final List<Map<String, dynamic>> _givenAnswers = [];
  final DateTime _startedAt = DateTime.now();
  int _sessionXp = -1;

  @override
  void initState() {
    super.initState();
    _load();
    _player.playerStateStream.listen((s) {
      if (mounted) {
        setState(() => _speaking = s.playing || s.processingState == ProcessingState.loading);
      }
    });
  }

  @override
  void dispose() {
    _player.dispose();
    _fillCtrl.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      var qs = widget.preloaded;
      if (qs == null || qs.isEmpty) {
        qs = await widget.api.questions(widget.folderId);
      }
      if (!mounted) return;
      setState(() {
        _questions = qs!;
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _loadError = 'تعذر تحميل الأسئلة';
      });
    }
  }

  Map<String, dynamic> get _q => _questions[_index];
  bool get _isFill => (_q['options'] as List?)?.isEmpty ?? true;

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
      final res = await widget.api.answer(_q['id'].toString(), answer);
      _givenAnswers.add({'id': _q['id'].toString(), 'answer': answer});
      if (!mounted) return;
      setState(() {
        _checking = false;
        _correct = res.correct;
        _correctAnswer = res.correctAnswer;
        _explanation = res.explanation;
        if (res.correct) _score++;
      });
      HapticFeedback.lightImpact();
    } catch (e) {
      if (!mounted) return;
      setState(() => _checking = false);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(e.toString())),
      );
    }
  }

  Future<void> _recordSession() async {
    if (_givenAnswers.isEmpty) return;
    try {
      final res = await widget.api.recordPractice(
        folderId: widget.folderId,
        mode: 'quiz',
        answers: _givenAnswers,
        durationSec: DateTime.now().difference(_startedAt).inSeconds,
        setKey:
            'flutter-${widget.folderId}-${_startedAt.millisecondsSinceEpoch}',
      );
      final xp = (res['xp_earned'] as num?)?.toInt();
      if (xp != null && mounted) setState(() => _sessionXp = xp);
    } catch (_) {
      // تسجيل الجلسة إضافة فوق التصحيح الفوري — فشله مش بيكسر النتيجة.
    }
  }

  void _next() {
    if (_index + 1 >= _questions.length) {
      setState(() => _finished = true);
      _recordSession();
    } else {
      setState(() {
        _index++;
        _selected = null;
        _fillCtrl.clear();
        _correct = null;
        _correctAnswer = '';
        _explanation = '';
      });
      _player.stop();
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text(widget.title),
        actions: [
          if (!_loading && _questions.isNotEmpty && !_finished)
            Padding(
              padding: const EdgeInsetsDirectional.only(end: RafiqTokens.s4),
              child: Center(
                child: SoftChip(
                  label: '${_index + 1} / ${_questions.length}',
                  color: RafiqTokens.teal,
                  icon: Icons.quiz_rounded,
                ),
              ),
            ),
        ],
      ),
      body: _buildBody(),
    );
  }

  Widget _buildBody() {
    if (_loading) {
      return ListView(
        padding: const EdgeInsets.all(RafiqTokens.s5),
        children: const [
          Skeleton(height: 10, radius: 99),
          SizedBox(height: RafiqTokens.s6),
          SkeletonCard(height: 150),
          SizedBox(height: RafiqTokens.s4),
          SkeletonCard(height: 64),
          SizedBox(height: RafiqTokens.s3),
          SkeletonCard(height: 64),
          SizedBox(height: RafiqTokens.s3),
          SkeletonCard(height: 64),
        ],
      );
    }
    if (_loadError != null) {
      return EmptyState(
        icon: Icons.cloud_off_rounded,
        title: _loadError!,
        actionLabel: 'إعادة المحاولة',
        onAction: () {
          setState(() {
            _loading = true;
            _loadError = null;
          });
          _load();
        },
      );
    }
    if (_questions.isEmpty) {
      return const EmptyState(
        icon: Icons.quiz_rounded,
        title: 'لا توجد أسئلة في هذا الدرس بعد',
      );
    }
    if (_finished) return _finishView();
    return _questionView();
  }

  Widget _questionView() {
    final theme = Theme.of(context);
    final dark = theme.brightness == Brightness.dark;
    final reduce = MediaQuery.of(context).disableAnimations;
    final options = ((_q['options'] as List?) ?? [])
        .map((e) => e.toString())
        .toList();
    final progress = (_index + (_correct != null ? 1 : 0)) / _questions.length;
    return ListView(
      padding: const EdgeInsets.fromLTRB(
        RafiqTokens.s5,
        RafiqTokens.s3,
        RafiqTokens.s5,
        RafiqTokens.s8,
      ),
      children: [
        ClipRRect(
          borderRadius: BorderRadius.circular(99),
          child: TweenAnimationBuilder<double>(
            tween: Tween(end: progress),
            duration: Duration(milliseconds: reduce ? 0 : 450),
            builder: (_, v, __) => LinearProgressIndicator(
              value: v,
              minHeight: 9,
              backgroundColor: RafiqTokens.teal.withOpacity(0.15),
              valueColor:
                  const AlwaysStoppedAnimation(RafiqTokens.tealBright),
            ),
          ),
        ),
        const SizedBox(height: RafiqTokens.s5),
        AnimatedSwitcher(
          duration: Duration(milliseconds: reduce ? 0 : 280),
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
                  for (final opt in options) ...[
                    _optionTile(opt),
                    const SizedBox(height: RafiqTokens.s3),
                  ],
              ],
            ),
          ),
        ),
        AnimatedSize(
          duration: Duration(milliseconds: reduce ? 0 : 300),
          alignment: Alignment.topCenter,
          child: _correct == null
              ? const SizedBox.shrink()
              : _feedbackPanel(theme),
        ),
        const SizedBox(height: RafiqTokens.s5),
        if (_correct == null)
          GradientButton(
            label: 'تأكيد الإجابة',
            icon: Icons.check_rounded,
            busy: _checking,
            gradient: RafiqTokens.tealGradient,
            onPressed: _checking ? null : _submit,
          )
        else
          GradientButton(
            label: _index + 1 >= _questions.length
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

  Widget _optionTile(String opt) {
    final theme = Theme.of(context);
    final answered = _correct != null;
    final isSelected = _selected == opt;
    final isRight = answered && opt == _correctAnswer;
    final isWrongPick = answered && isSelected && _correct == false;
    Color border = Colors.transparent;
    Color bg = theme.brightness == Brightness.dark
        ? RafiqTokens.surface2Dark
        : RafiqTokens.surface2Light;
    if (isRight) {
      border = RafiqTokens.success;
      bg = RafiqTokens.success.withOpacity(0.13);
    } else if (isWrongPick) {
      border = RafiqTokens.danger;
      bg = RafiqTokens.danger.withOpacity(0.1);
    } else if (isSelected) {
      border = RafiqTokens.teal;
      bg = RafiqTokens.teal.withOpacity(0.1);
    }
    return AnimatedContainer(
      duration: const Duration(milliseconds: 200),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(RafiqTokens.rMd),
        border: Border.all(color: border, width: isSelected || answered && (isRight || isWrongPick) ? 2 : 1),
      ),
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          borderRadius: BorderRadius.circular(RafiqTokens.rMd),
          onTap: answered
              ? null
              : () {
                  setState(() => _selected = opt);
                  HapticFeedback.selectionClick();
                },
          child: Padding(
            padding: const EdgeInsets.symmetric(
              horizontal: RafiqTokens.s4,
              vertical: RafiqTokens.s4,
            ),
            child: Row(
              children: [
                AnimatedContainer(
                  duration: const Duration(milliseconds: 200),
                  width: 26,
                  height: 26,
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    color: isRight
                        ? RafiqTokens.success
                        : isWrongPick
                            ? RafiqTokens.danger
                            : isSelected
                                ? RafiqTokens.teal
                                : Colors.transparent,
                    border: Border.all(
                      color: isSelected || isRight || isWrongPick
                          ? Colors.transparent
                          : theme.colorScheme.onSurface.withOpacity(0.3),
                      width: 2,
                    ),
                  ),
                  child: isRight
                      ? const Icon(Icons.check, size: 16, color: Colors.white)
                      : isWrongPick
                          ? const Icon(Icons.close,
                              size: 16, color: Colors.white)
                          : isSelected
                              ? const Icon(Icons.circle,
                                  size: 10, color: Colors.white)
                              : null,
                ),
                const SizedBox(width: RafiqTokens.s3),
                Expanded(
                  child: Text(
                    opt,
                    style: theme.textTheme.bodyLarge?.copyWith(
                      fontWeight:
                          isSelected || isRight ? FontWeight.w700 : FontWeight.w500,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _feedbackPanel(ThemeData theme) {
    final ok = _correct == true;
    final color = ok ? RafiqTokens.success : RafiqTokens.danger;
    return Container(
      margin: const EdgeInsets.only(top: RafiqTokens.s5),
      padding: const EdgeInsets.all(RafiqTokens.s5),
      decoration: BoxDecoration(
        color: color.withOpacity(0.1),
        borderRadius: BorderRadius.circular(RafiqTokens.rMd),
        border: Border.all(color: color.withOpacity(0.45)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(
                ok
                    ? Icons.celebration_rounded
                    : Icons.lightbulb_outline_rounded,
                color: color,
              ),
              const SizedBox(width: RafiqTokens.s2),
              Text(
                ok ? 'إجابة صحيحة، أحسنت!' : 'الإجابة الصحيحة: $_correctAnswer',
                style: theme.textTheme.titleMedium?.copyWith(color: color),
              ),
            ],
          ),
          if (_explanation.isNotEmpty) ...[
            const SizedBox(height: RafiqTokens.s2),
            Text(_explanation, style: theme.textTheme.bodyMedium),
          ],
        ],
      ),
    );
  }

  Widget _finishView() {
    final theme = Theme.of(context);
    final total = _questions.length;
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
            Text('انتهت الأسئلة', style: theme.textTheme.headlineMedium),
            const SizedBox(height: RafiqTokens.s2),
            Text(
              'أجبت صح على $_score من $total أسئلة ($pct%)',
              style: theme.textTheme.bodyLarge,
            ),
            if (_sessionXp > 0) ...[
              const SizedBox(height: RafiqTokens.s2),
              SoftChip(
                label: 'كسبت +$_sessionXp XP من الجلسة',
                color: RafiqTokens.marigold,
                icon: Icons.bolt_rounded,
              ),
            ],
            const SizedBox(height: RafiqTokens.s8),
            GradientButton(
              label: 'رجوع للدروس',
              icon: Icons.arrow_back_rounded,
              onPressed: () => Navigator.of(context).pop(),
            ),
          ],
        ),
      ),
    );
  }
}
