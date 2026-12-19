import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:just_audio/just_audio.dart';

import '../api.dart';
import '../prefs.dart';
import '../theme.dart';
import '../widgets.dart';
import 'session_parts.dart';

/// مراجعة اليوم: ملخص المستحقات من جدول التكرار المتباعد + بدء جلسة
/// مراجعة حقيقية من /api/learn/daily بنفس التصحيح الخادمي بتاع الويب
/// (أسئلة وكلمات وجدول ضرب بتتدرج خادميًا، والبطاقات تقييم ذاتي).
class ReviewTab extends StatefulWidget {
  const ReviewTab({super.key, required this.api});

  final Api api;

  @override
  State<ReviewTab> createState() => _ReviewTabState();
}

class _ReviewTabState extends State<ReviewTab> {
  late Future<Map<String, dynamic>> _future;

  @override
  void initState() {
    super.initState();
    _future = widget.api.dailySummary();
  }

  void _reload() => setState(() => _future = widget.api.dailySummary());

  Future<void> _start() async {
    final changed = await Navigator.of(context).push<bool>(
      MaterialPageRoute(builder: (_) => ReviewSessionScreen(api: widget.api)),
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
                SkeletonCard(height: 170),
                SizedBox(height: RafiqTokens.s4),
                SkeletonCard(height: 90),
              ],
            );
          }
          if (snap.hasError) {
            return EmptyState(
              icon: Icons.cloud_off_rounded,
              title: 'تعذر تحميل مراجعة اليوم',
              actionLabel: 'إعادة المحاولة',
              onAction: _reload,
            );
          }
          final s = snap.data ?? {};
          final count = (s['count'] as num?)?.toInt() ?? 0;
          final reviewed = (s['reviewedToday'] as num?)?.toInt() ?? 0;
          final correctToday = (s['correctToday'] as num?)?.toInt() ?? 0;
          final finished = s['finishedToday'] == true;
          final theme = Theme.of(context);
          final dark = theme.brightness == Brightness.dark;
          return ListView(
            padding: const EdgeInsets.all(RafiqTokens.s5),
            children: [
              Container(
                padding: const EdgeInsets.all(RafiqTokens.s6),
                decoration: BoxDecoration(
                  gradient: RafiqTokens.tealGradient,
                  borderRadius: BorderRadius.circular(RafiqTokens.rLg),
                  boxShadow: RafiqTokens.cardShadow(dark),
                border: RafiqTokens.inkBorder(dark),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        const Icon(Icons.today_rounded,
                            color: RafiqTokens.onCardTeal, size: 30),
                        const SizedBox(width: RafiqTokens.s3),
                        Text(
                          'مراجعة اليوم',
                          style: theme.textTheme.headlineSmall
                              ?.copyWith(color: RafiqTokens.onCardTeal),
                        ),
                      ],
                    ),
                    const SizedBox(height: RafiqTokens.s3),
                    Text(
                      count == 0
                          ? 'لا مراجعات مستحقة النهاردة — ذاكرت كل اللي عليك!'
                          : 'عندك $count عنصر مستحق للمراجعة النهاردة',
                      style: theme.textTheme.bodyLarge?.copyWith(
                          color: RafiqTokens.onCardTeal.withOpacity(0.9)),
                    ),
                    if (reviewed > 0) ...[
                      const SizedBox(height: RafiqTokens.s2),
                      Text(
                        'راجعت النهاردة $reviewed عنصر، منهم $correctToday صح',
                        style: theme.textTheme.bodyMedium?.copyWith(
                            color: RafiqTokens.onCardTeal.withOpacity(0.85)),
                      ),
                    ],
                    if (finished) ...[
                      const SizedBox(height: RafiqTokens.s2),
                      const SoftChip(
                        label: 'خلصت جلسة النهاردة',
                        color: Colors.white,
                        icon: Icons.check_circle_rounded,
                      ),
                    ],
                  ],
                ),
              ),
              const SizedBox(height: RafiqTokens.s5),
              Wrap(
                spacing: RafiqTokens.s2,
                runSpacing: RafiqTokens.s2,
                children: [
                  SoftChip(
                    label: 'كلمات: ${(s['words'] as num?)?.toInt() ?? 0}',
                    color: RafiqTokens.cobalt,
                    icon: Icons.translate_rounded,
                  ),
                  SoftChip(
                    label: 'بطاقات: ${(s['cards'] as num?)?.toInt() ?? 0}',
                    color: RafiqTokens.plum,
                    icon: Icons.style_rounded,
                  ),
                  SoftChip(
                    label: 'أسئلة: ${(s['questions'] as num?)?.toInt() ?? 0}',
                    color: RafiqTokens.terracotta,
                    icon: Icons.quiz_rounded,
                  ),
                  SoftChip(
                    label: 'جدول ضرب: ${(s['times'] as num?)?.toInt() ?? 0}',
                    color: RafiqTokens.marigold,
                    icon: Icons.calculate_rounded,
                  ),
                  SoftChip(
                    label: 'مستحق بكرة: ${(s['dueTomorrow'] as num?)?.toInt() ?? 0}',
                    color: RafiqTokens.teal,
                    icon: Icons.event_rounded,
                  ),
                ],
              ),
              const SizedBox(height: RafiqTokens.s6),
              if (count == 0)
                const EmptyState(
                  icon: Icons.celebration_rounded,
                  title: 'لا مراجعات اليوم',
                  subtitle: 'ارجع بكرة — التكرار المتباعد هيجهز لك عناصر جديدة',
                )
              else
                GradientButton(
                  label: finished ? 'راجع تاني' : 'ابدأ المراجعة',
                  icon: Icons.play_arrow_rounded,
                  gradient: RafiqTokens.tealGradient,
                  onPressed: _start,
                ),
            ],
          );
        },
      ),
    );
  }
}

// ---------------------------------------------------------------------------

/// جلسة مراجعة اليوم: عناصر مخلوطة (سؤال/كلمة/بطاقة/جدول ضرب) بتتسجل
/// إجابة إجابة عند السيرفر، والإنهاء بيحسب النتيجة ويدي XP الجلسة.
class ReviewSessionScreen extends StatefulWidget {
  const ReviewSessionScreen({super.key, required this.api});

  final Api api;

  @override
  State<ReviewSessionScreen> createState() => _ReviewSessionScreenState();
}

class _ReviewSessionScreenState extends State<ReviewSessionScreen> {
  final AudioPlayer _player = AudioPlayer();
  List<Map<String, dynamic>> _items = [];
  bool _loading = true;
  String? _loadError;

  int _index = 0;
  String? _selected;
  final TextEditingController _fillCtrl = TextEditingController();
  bool _checking = false;
  bool? _correct;
  String _correctAnswer = '';
  String _explanation = '';
  bool _cardFlipped = false;
  int _score = 0;
  bool _finished = false;
  bool _finishing = false;
  Map<String, dynamic>? _finishResult;
  bool _speaking = false;
  final List<Map<String, dynamic>> _answers = [];
  final DateTime _startedAt = DateTime.now();
  final String _sessionKey =
      'flutter-${DateTime.now().millisecondsSinceEpoch}';

  @override
  void initState() {
    super.initState();
    _load();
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

  Future<void> _load() async {
    try {
      final data = await widget.api.dailyReview();
      final items = (data['items'] as List? ?? [])
          .whereType<Map>()
          .map((e) => Map<String, dynamic>.from(e))
          .toList();
      if (!mounted) return;
      setState(() {
        _items = items;
        _loading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _loadError = 'تعذر تحميل المراجعة';
      });
    }
  }

  Map<String, dynamic> get _item => _items[_index];
  String get _kind => _item['kind']?.toString() ?? 'question';
  bool get _isCard => _kind == 'card';

  List<String> get _options {
    final raw = _item['options'];
    if (raw is List) return raw.map((e) => e.toString()).toList();
    return [];
  }

  bool get _isFill => !_isCard && _options.isEmpty;

  String get _prompt {
    switch (_kind) {
      case 'word':
        final emoji = _item['emoji']?.toString() ?? '';
        final word = _item['word']?.toString() ?? '';
        return '${emoji.isEmpty ? '' : '$emoji '}ايه معنى كلمة "$word"؟';
      case 'times':
        return 'كام حاصل ضرب ${_item['a']} × ${_item['b']}؟';
      case 'card':
        return _item['front']?.toString() ?? '';
      default:
        return _item['prompt']?.toString() ?? '';
    }
  }

  String get _speakText {
    switch (_kind) {
      case 'word':
        return _item['word']?.toString() ?? '';
      case 'times':
        return '${_item['a']} في ${_item['b']}';
      default:
        return _item['prompt']?.toString() ??
            _item['front']?.toString() ??
            '';
    }
  }

  Future<void> _speak() async {
    if (SoundGate.muted) return;
    final text = _speakText;
    if (text.isEmpty) return;
    try {
      await _player.stop();
      await _player.setUrl(widget.api.ttsUrl(text));
      await _player.play();
    } catch (_) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('الصوت غير متاح الآن، حاول بعد قليل')),
      );
    }
  }

  Future<void> _submit() async {
    if (_checking || _correct != null) return;
    if (_isCard) {
      if (!_cardFlipped) return;
      return;
    }
    final answer = _isFill ? _fillCtrl.text.trim() : _selected;
    if (answer == null || answer.isEmpty) return;
    setState(() => _checking = true);
    try {
      final res = await widget.api.dailyAnswer(
        type: _kind,
        id: _item['id'].toString(),
        answer: answer,
      );
      if (!mounted) return;
      _answers.add({'type': _kind, 'id': _item['id'].toString(), 'answer': answer});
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
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(e.toString())));
    }
  }

  Future<void> _rateCard(bool known) async {
    if (_checking || _correct != null) return;
    setState(() => _checking = true);
    try {
      final res = await widget.api.dailyAnswer(
        type: 'card',
        id: _item['id'].toString(),
        selfCorrect: known,
      );
      if (!mounted) return;
      _answers.add({
        'type': 'card',
        'id': _item['id'].toString(),
        'correct': known,
      });
      setState(() {
        _checking = false;
        _correct = res.correct;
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

  Future<void> _next() async {
    if (_index + 1 >= _items.length) {
      setState(() => _finishing = true);
      try {
        final result = await widget.api.dailyFinish(
          _answers,
          DateTime.now().difference(_startedAt).inSeconds,
          _sessionKey,
        );
        if (!mounted) return;
        setState(() {
          _finishResult = result;
          _finished = true;
          _finishing = false;
        });
      } catch (_) {
        if (!mounted) return;
        setState(() {
          _finished = true;
          _finishing = false;
        });
      }
    } else {
      setState(() {
        _index++;
        _selected = null;
        _fillCtrl.clear();
        _correct = null;
        _correctAnswer = '';
        _explanation = '';
        _cardFlipped = false;
      });
      _player.stop();
    }
  }

  @override
  Widget build(BuildContext context) {
    return PopScope(
      canPop: _finished || _answers.isEmpty,
      child: Scaffold(
        appBar: AppBar(
          title: const Text('مراجعة اليوم'),
          actions: [
            if (!_loading && _items.isNotEmpty && !_finished)
              Padding(
                padding:
                    const EdgeInsetsDirectional.only(end: RafiqTokens.s4),
                child: Center(
                  child: SoftChip(
                    label: '${_index + 1} / ${_items.length}',
                    color: RafiqTokens.teal,
                    icon: Icons.today_rounded,
                  ),
                ),
              ),
          ],
        ),
        body: _buildBody(),
      ),
    );
  }

  Widget _buildBody() {
    if (_loading) {
      return ListView(
        padding: const EdgeInsets.all(RafiqTokens.s5),
        children: const [
          Skeleton(height: 10, radius: 99),
          SizedBox(height: RafiqTokens.s6),
          SkeletonCard(height: 170),
          SizedBox(height: RafiqTokens.s4),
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
    if (_items.isEmpty) {
      return const EmptyState(
        icon: Icons.celebration_rounded,
        title: 'لا مراجعات اليوم',
        subtitle: 'كل عناصر التكرار المتباعد مش مستحقة دلوقتي',
      );
    }
    if (_finished) return _finishView();
    if (_finishing) {
      return const Center(child: CircularProgressIndicator());
    }
    return _itemView();
  }

  Widget _kindChip() {
    final (label, color, icon) = switch (_kind) {
      'word' => ('كلمة', RafiqTokens.cobalt, Icons.translate_rounded),
      'card' => ('بطاقة', RafiqTokens.plum, Icons.style_rounded),
      'times' => ('جدول ضرب', RafiqTokens.marigold, Icons.calculate_rounded),
      _ => ('سؤال', RafiqTokens.terracotta, Icons.quiz_rounded),
    };
    final folder = _item['folder_name']?.toString() ?? '';
    return Wrap(
      spacing: RafiqTokens.s2,
      children: [
        SoftChip(label: label, color: color, icon: icon),
        if (folder.isNotEmpty)
          SoftChip(
            label: folder,
            color: RafiqTokens.teal,
            icon: Icons.folder_rounded,
          ),
      ],
    );
  }

  Widget _itemView() {
    final theme = Theme.of(context);
    final dark = theme.brightness == Brightness.dark;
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
          total: _items.length,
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
                _kindChip(),
                const SizedBox(height: RafiqTokens.s4),
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(
                      child: Text(
                        _isCard && _cardFlipped
                            ? (_item['back']?.toString() ?? '')
                            : _prompt,
                        style: theme.textTheme.headlineSmall
                            ?.copyWith(height: 1.5),
                      ),
                    ),
                    const SizedBox(width: RafiqTokens.s2),
                    _speakButton(),
                  ],
                ),
                if (_isCard && !_cardFlipped &&
                    (_item['hint']?.toString() ?? '').isNotEmpty) ...[
                  const SizedBox(height: RafiqTokens.s3),
                  Text(
                    'تلميح: ${_item['hint']}',
                    style: theme.textTheme.bodyMedium?.copyWith(
                      color: theme.colorScheme.onSurface.withOpacity(0.6),
                    ),
                  ),
                ],
                const SizedBox(height: RafiqTokens.s6),
                if (_isCard)
                  _cardActions(theme)
                else if (_isFill)
                  TextField(
                    controller: _fillCtrl,
                    enabled: _correct == null,
                    keyboardType:
                        _kind == 'times' ? TextInputType.number : null,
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
        if (!_isCard)
          AnimatedSize(
            duration: const Duration(milliseconds: 300),
            alignment: Alignment.topCenter,
            child: _correct == null
                ? const SizedBox.shrink()
                : AnswerFeedback(
                    correct: _correct!,
                    correctAnswer: _correctAnswer,
                    explanation: _explanation,
                  ),
          ),
        const SizedBox(height: RafiqTokens.s5),
        if (_isCard)
          _cardBottomButton()
        else if (_correct == null)
          GradientButton(
            label: 'تأكيد الإجابة',
            icon: Icons.check_rounded,
            busy: _checking,
            gradient: RafiqTokens.tealGradient,
            onPressed: _checking ? null : _submit,
          )
        else
          GradientButton(
            label: _index + 1 >= _items.length
                ? 'إنهاء وعرض النتيجة'
                : 'العنصر التالي',
            icon: Icons.arrow_back_rounded,
            onPressed: _next,
          ),
      ],
    );
  }

  Widget _cardActions(ThemeData theme) {
    if (!_cardFlipped) {
      return GradientButton(
        label: 'اقلب البطاقة',
        icon: Icons.flip_rounded,
        gradient: RafiqTokens.brandGradient,
        onPressed: () => setState(() => _cardFlipped = true),
      );
    }
    if (_correct != null) {
      return AnswerFeedback(
        correct: _correct!,
        correctAnswer: '',
        explanation: _correct!
            ? 'تمام — البطاقة دي هتتأجل لفترة أطول'
            : 'هترجع لك قريب عشان تثبت',
      );
    }
    return Row(
      children: [
        Expanded(
          child: GradientButton(
            label: 'كنت عارفها',
            icon: Icons.check_rounded,
            gradient: RafiqTokens.tealGradient,
            busy: _checking,
            onPressed: _checking ? null : () => _rateCard(true),
          ),
        ),
        const SizedBox(width: RafiqTokens.s3),
        Expanded(
          child: GradientButton(
            label: 'لسه مش عارفها',
            icon: Icons.replay_rounded,
            gradient: const LinearGradient(
              colors: [RafiqTokens.danger, RafiqTokens.ember],
            ),
            busy: _checking,
            onPressed: _checking ? null : () => _rateCard(false),
          ),
        ),
      ],
    );
  }

  Widget _cardBottomButton() {
    if (_correct == null) return const SizedBox.shrink();
    return GradientButton(
      label: _index + 1 >= _items.length ? 'إنهاء وعرض النتيجة' : 'العنصر التالي',
      icon: Icons.arrow_back_rounded,
      onPressed: _next,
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
    final total = _items.length;
    final xp = (_finishResult?['xp'] as num?)?.toInt();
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
            Text('خلصت مراجعة اليوم', style: theme.textTheme.headlineMedium),
            const SizedBox(height: RafiqTokens.s2),
            Text(
              'أجبت صح على $_score من $total عناصر ($pct%)',
              style: theme.textTheme.bodyLarge,
            ),
            if (xp != null && xp > 0) ...[
              const SizedBox(height: RafiqTokens.s2),
              SoftChip(
                label: '+$xp XP',
                color: RafiqTokens.marigold,
                icon: Icons.star_rounded,
              ),
            ],
            const SizedBox(height: RafiqTokens.s8),
            GradientButton(
              label: 'رجوع',
              icon: Icons.arrow_back_rounded,
              onPressed: () => Navigator.of(context).pop(true),
            ),
          ],
        ),
      ),
    );
  }
}
