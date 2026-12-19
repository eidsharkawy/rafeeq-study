import 'package:flutter/material.dart';

import 'theme.dart';

/// زر أساسي بتدرج العلامة + micro-interaction: انكماش خفيف عند اللمس
/// وظل ملوّن ناعم. بيحترم reduced motion تلقائيًا عبر مدة صفرية فعلية
/// لما النظام يطلب تقليل الحركة (بنقرأها من MediaQuery).
class GradientButton extends StatefulWidget {
  const GradientButton({
    super.key,
    required this.label,
    required this.onPressed,
    this.icon,
    this.gradient = RafiqTokens.brandGradient,
    this.busy = false,
  });

  final String label;
  final VoidCallback? onPressed;
  final IconData? icon;
  final Gradient gradient;
  final bool busy;

  @override
  State<GradientButton> createState() => _GradientButtonState();
}

class _GradientButtonState extends State<GradientButton> {
  bool _down = false;

  @override
  Widget build(BuildContext context) {
    final reduce = MediaQuery.of(context).disableAnimations;
    final enabled = widget.onPressed != null && !widget.busy;
    final dark = Theme.of(context).brightness == Brightness.dark;
    // روح الاستراحة: لون مسطّح واحد (أول لون في الـgradient)، حدّ حبر
    // 3px، ظلّ صلب بينكمش فعليًا مع الضغط، ونصّ مقرون آمن التباين.
    final bg = widget.gradient.colors.first;
    final fg = RafiqTokens.pairedTextFor(bg);
    final pressed = _down && enabled && !reduce;
    return GestureDetector(
      onTapDown: enabled ? (_) => setState(() => _down = true) : null,
      onTapUp: enabled ? (_) => setState(() => _down = false) : null,
      onTapCancel: enabled ? () => setState(() => _down = false) : null,
      child: AnimatedContainer(
        duration: Duration(milliseconds: reduce ? 0 : 120),
        transform: Matrix4.translationValues(
            pressed ? 2 : 0, pressed ? 2 : 0, 0),
        decoration: BoxDecoration(
          color: enabled ? bg : Colors.grey.withOpacity(0.35),
          borderRadius: BorderRadius.circular(999),
          border: enabled
              ? Border.all(
                  color: dark ? RafiqTokens.inkDark : RafiqTokens.inkLight,
                  width: 3,
                )
              : null,
          boxShadow: enabled
              ? [
                  BoxShadow(
                    color:
                        dark ? RafiqTokens.inkDark : RafiqTokens.inkLight,
                    offset: pressed ? const Offset(2, 2) : const Offset(4, 4),
                    blurRadius: 0,
                  ),
                ]
              : null,
        ),
        child: Material(
          color: Colors.transparent,
          child: InkWell(
            borderRadius: BorderRadius.circular(999),
            onTap: enabled ? widget.onPressed : null,
            child: Padding(
              padding:
                  const EdgeInsets.symmetric(horizontal: 26, vertical: 14),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  if (widget.busy)
                    SizedBox(
                      width: 20,
                      height: 20,
                      child: CircularProgressIndicator(
                        strokeWidth: 2.5,
                        color: fg,
                      ),
                    )
                  else if (widget.icon != null)
                    Icon(widget.icon, color: fg, size: 21),
                  if (widget.busy || widget.icon != null)
                    const SizedBox(width: RafiqTokens.s2),
                  Text(
                    widget.label,
                    style: TextStyle(
                      color: fg,
                      fontSize: 16.5,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// هيكل تحميل (skeleton) بنبضة ناعمة — بيختفي فورًا مع reduced motion.
class Skeleton extends StatefulWidget {
  const Skeleton({super.key, this.width, this.height = 16, this.radius = 10});

  final double? width;
  final double height;
  final double radius;

  @override
  State<Skeleton> createState() => _SkeletonState();
}

class _SkeletonState extends State<Skeleton>
    with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1100),
  );

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted && !MediaQuery.of(context).disableAnimations) {
        _c.repeat(reverse: true);
      }
    });
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    final baseColor =
        dark ? RafiqTokens.surface2Dark : RafiqTokens.surface2Light;
    return AnimatedBuilder(
      animation: _c,
      builder: (_, __) => Container(
        width: widget.width,
        height: widget.height,
        decoration: BoxDecoration(
          color: baseColor.withOpacity(0.55 + 0.35 * _c.value),
          borderRadius: BorderRadius.circular(widget.radius),
        ),
      ),
    );
  }
}

class SkeletonCard extends StatelessWidget {
  const SkeletonCard({super.key, this.height = 92});
  final double height;

  @override
  Widget build(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    return Container(
      height: height,
      padding: const EdgeInsets.all(RafiqTokens.s4),
      decoration: BoxDecoration(
        color: dark ? RafiqTokens.surfaceDark : RafiqTokens.surfaceLight,
        borderRadius: BorderRadius.circular(RafiqTokens.rMd),
        border: RafiqTokens.inkBorder(dark),
        boxShadow: RafiqTokens.cardShadow(dark),
      ),
      child: const Row(
        children: [
          Skeleton(width: 56, height: 56, radius: 16),
          SizedBox(width: RafiqTokens.s3),
          Expanded(
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Skeleton(width: 140, height: 15),
                SizedBox(height: RafiqTokens.s2),
                Skeleton(width: 90, height: 12),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// حالة فراغ/خطأ مصممة: أيقونة في فقاعة متدرجة + عنوان + وصف + إجراء.
class EmptyState extends StatelessWidget {
  const EmptyState({
    super.key,
    required this.icon,
    required this.title,
    this.subtitle,
    this.actionLabel,
    this.onAction,
  });

  final IconData icon;
  final String title;
  final String? subtitle;
  final String? actionLabel;
  final VoidCallback? onAction;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(RafiqTokens.s8),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 92,
              height: 92,
              decoration: BoxDecoration(
                color: RafiqTokens.cardYellow,
                shape: BoxShape.circle,
                border: Border.all(
                  color: Theme.of(context).brightness == Brightness.dark
                      ? RafiqTokens.inkDark
                      : RafiqTokens.inkLight,
                  width: 3,
                ),
                boxShadow: RafiqTokens.hardShadow(
                    Theme.of(context).brightness == Brightness.dark,
                    offset: 4),
              ),
              child: Icon(icon, size: 42, color: RafiqTokens.inkLight),
            ),
            const SizedBox(height: RafiqTokens.s5),
            Text(
              title,
              style: theme.textTheme.headlineSmall,
              textAlign: TextAlign.center,
            ),
            if (subtitle != null) ...[
              const SizedBox(height: RafiqTokens.s2),
              Text(
                subtitle!,
                style: theme.textTheme.bodyMedium?.copyWith(
                  color: theme.colorScheme.onSurface.withOpacity(0.65),
                ),
                textAlign: TextAlign.center,
              ),
            ],
            if (actionLabel != null && onAction != null) ...[
              const SizedBox(height: RafiqTokens.s6),
              GradientButton(label: actionLabel!, onPressed: onAction),
            ],
          ],
        ),
      ),
    );
  }
}

/// عنوان قسم بإيقاع ثابت.
class SectionHeader extends StatelessWidget {
  const SectionHeader(this.text, {super.key});
  final String text;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(
        top: RafiqTokens.s6,
        bottom: RafiqTokens.s3,
      ),
      child: Row(
        children: [
          Container(
            width: 7,
            height: 24,
            decoration: BoxDecoration(
              color: RafiqTokens.badgeRed,
              borderRadius: BorderRadius.circular(4),
              border: Border.all(
                color: Theme.of(context).brightness == Brightness.dark
                    ? RafiqTokens.inkDark
                    : RafiqTokens.inkLight,
                width: 1.6,
              ),
            ),
          ),
          const SizedBox(width: RafiqTokens.s2),
          Text(text, style: Theme.of(context).textTheme.titleLarge),
        ],
      ),
    );
  }
}

/// شارة صغيرة ملوّنة (chip).
class SoftChip extends StatelessWidget {
  const SoftChip({super.key, required this.label, required this.color, this.icon});

  final String label;
  final Color color;
  final IconData? icon;

  @override
  Widget build(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    final fg = RafiqTokens.pairedTextFor(color);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: color,
        borderRadius: BorderRadius.circular(999),
        border: Border.all(
          color: dark ? RafiqTokens.inkDark : RafiqTokens.inkLight,
          width: 2,
        ),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (icon != null) ...[
            Icon(icon, size: 14, color: fg),
            const SizedBox(width: 4),
          ],
          Text(
            label,
            style: TextStyle(
              color: fg,
              fontSize: 12.5,
              fontWeight: FontWeight.w800,
            ),
          ),
        ],
      ),
    );
  }
}
