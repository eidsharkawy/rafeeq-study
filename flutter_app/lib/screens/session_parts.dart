import 'package:flutter/material.dart';

import '../theme.dart';

/// اختيار إجابة لمسي كبير — نفس لغة شاشة السؤال الأساسية، مشترك بين
/// جلسات مراجعة اليوم وتدريب بنك الأخطاء.
class AnswerOptionTile extends StatelessWidget {
  const AnswerOptionTile({
    super.key,
    required this.label,
    required this.selected,
    required this.answered,
    required this.isRight,
    required this.isWrongPick,
    required this.onTap,
  });

  final String label;
  final bool selected;
  final bool answered;
  final bool isRight;
  final bool isWrongPick;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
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
    } else if (selected) {
      border = RafiqTokens.teal;
      bg = RafiqTokens.teal.withOpacity(0.1);
    }
    return AnimatedContainer(
      duration: const Duration(milliseconds: 200),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(RafiqTokens.rMd),
        border: Border.all(
          color: border,
          width: selected || isRight || isWrongPick ? 2 : 1,
        ),
      ),
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          borderRadius: BorderRadius.circular(RafiqTokens.rMd),
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.symmetric(
              horizontal: RafiqTokens.s4,
              vertical: RafiqTokens.s4,
            ),
            child: Row(
              children: [
                Container(
                  width: 26,
                  height: 26,
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    color: isRight
                        ? RafiqTokens.success
                        : isWrongPick
                            ? RafiqTokens.danger
                            : selected
                                ? RafiqTokens.teal
                                : Colors.transparent,
                    border: Border.all(
                      color: selected || isRight || isWrongPick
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
                          : selected
                              ? const Icon(Icons.circle,
                                  size: 10, color: Colors.white)
                              : null,
                ),
                const SizedBox(width: RafiqTokens.s3),
                Expanded(
                  child: Text(
                    label,
                    style: theme.textTheme.bodyLarge?.copyWith(
                      fontWeight: selected || isRight
                          ? FontWeight.w700
                          : FontWeight.w500,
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
}

/// لوحة التغذية الراجعة بعد الإجابة: صح/غلط + الإجابة الصحيحة + الشرح.
class AnswerFeedback extends StatelessWidget {
  const AnswerFeedback({
    super.key,
    required this.correct,
    required this.correctAnswer,
    required this.explanation,
  });

  final bool correct;
  final String correctAnswer;
  final String explanation;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final color = correct ? RafiqTokens.success : RafiqTokens.danger;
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
                correct
                    ? Icons.celebration_rounded
                    : Icons.lightbulb_outline_rounded,
                color: color,
              ),
              const SizedBox(width: RafiqTokens.s2),
              Expanded(
                child: Text(
                  correct
                      ? 'إجابة صحيحة، أحسنت!'
                      : 'الإجابة الصحيحة: $correctAnswer',
                  style: theme.textTheme.titleMedium?.copyWith(color: color),
                ),
              ),
            ],
          ),
          if (explanation.isNotEmpty) ...[
            const SizedBox(height: RafiqTokens.s2),
            Text(explanation, style: theme.textTheme.bodyMedium),
          ],
        ],
      ),
    );
  }
}

/// شريط تقدم جلسة (سؤال ن من م) مع شريط تقدم متحرك.
class SessionProgress extends StatelessWidget {
  const SessionProgress({
    super.key,
    required this.index,
    required this.total,
    required this.answeredCurrent,
  });

  final int index;
  final int total;
  final bool answeredCurrent;

  @override
  Widget build(BuildContext context) {
    final reduce = MediaQuery.of(context).disableAnimations;
    final progress = total == 0 ? 0.0 : (index + (answeredCurrent ? 1 : 0)) / total;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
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
        const SizedBox(height: RafiqTokens.s2),
        Text(
          '${index + 1} من $total',
          style: Theme.of(context).textTheme.bodySmall,
        ),
      ],
    );
  }
}
