import 'package:flutter/material.dart';

import '../api.dart';
import '../theme.dart';
import '../widgets.dart';

/// «اختيار كتبي»: كتب الطالب مجمعة حسب المادة، وكل كتاب checkbox
/// بيتحفظ فورًا (`POST /api/my-books`) وبيأثر على المواد والمكتبة
/// ومهام اليوم زي الويب بالظبط — الإخفاء مش حذف، والرجوع بيرجّع كل حاجة.
class MyBooksScreen extends StatefulWidget {
  const MyBooksScreen({super.key, required this.api});

  final Api api;

  @override
  State<MyBooksScreen> createState() => _MyBooksScreenState();
}

class _MyBooksScreenState extends State<MyBooksScreen> {
  late Future<Map<String, dynamic>> _future;
  final Set<String> _busy = {};

  @override
  void initState() {
    super.initState();
    _future = widget.api.myBooks();
  }

  Future<void> _toggle(
    Map<String, dynamic> book,
    bool selected,
    void Function(bool) applyLocal,
  ) async {
    final key = '${book['kind']}:${book['id']}';
    setState(() => _busy.add(key));
    applyLocal(selected);
    try {
      await widget.api.setBookSelected(
        book['kind']?.toString() ?? 'subject',
        book['id'].toString(),
        selected,
      );
    } catch (e) {
      applyLocal(!selected);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('تعذر الحفظ: $e')),
        );
      }
    } finally {
      if (mounted) setState(() => _busy.remove(key));
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('اختيار كتبي')),
      body: FutureBuilder(
        future: _future,
        builder: (context, snap) {
          if (snap.connectionState == ConnectionState.waiting) {
            return ListView(
              padding: const EdgeInsets.all(RafiqTokens.s5),
              children: const [
                SkeletonCard(),
                SizedBox(height: RafiqTokens.s3),
                SkeletonCard(),
              ],
            );
          }
          if (snap.hasError) {
            return EmptyState(
              icon: Icons.cloud_off_rounded,
              title: 'تعذر تحميل كتبك',
              actionLabel: 'إعادة المحاولة',
              onAction: () => setState(() => _future = widget.api.myBooks()),
            );
          }
          final groups = (snap.data!['groups'] as List? ?? [])
              .whereType<Map>()
              .map((e) => Map<String, dynamic>.from(e))
              .toList();
          if (groups.isEmpty) {
            return const EmptyState(
              icon: Icons.library_books_rounded,
              title: 'مفيش كتب لسه',
              subtitle: 'كتبك هتظهر هنا لما تتضاف لصفك',
            );
          }
          return ListView(
            padding: const EdgeInsets.all(RafiqTokens.s5),
            children: [
              Text(
                'اختار الكتب اللي تظهر لك في موادك ومكتبتك. إخفاء كتاب مش بيحذف تقدمك فيه.',
                style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                      color: Theme.of(context)
                          .colorScheme
                          .onSurface
                          .withOpacity(0.65),
                    ),
              ),
              for (final group in groups) ...[
                SectionHeader(group['label']?.toString() ?? ''),
                for (final raw in (group['books'] as List? ?? []))
                  if (raw is Map)
                    _BookTile(
                      book: Map<String, dynamic>.from(raw),
                      busy: _busy.contains(
                          '${raw['kind']}:${raw['id']}'),
                      onToggle: (book, selected, apply) =>
                          _toggle(book, selected, apply),
                    ),
              ],
              const SizedBox(height: RafiqTokens.s8),
            ],
          );
        },
      ),
    );
  }
}

class _BookTile extends StatefulWidget {
  const _BookTile({
    required this.book,
    required this.busy,
    required this.onToggle,
  });

  final Map<String, dynamic> book;
  final bool busy;
  final void Function(
    Map<String, dynamic> book,
    bool selected,
    void Function(bool) applyLocal,
  ) onToggle;

  @override
  State<_BookTile> createState() => _BookTileState();
}

class _BookTileState extends State<_BookTile> {
  late bool _selected = widget.book['selected'] == true;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final dark = theme.brightness == Brightness.dark;
    final detail = (widget.book['detailCount'] as num?)?.toInt() ?? 0;
    final isPdf = widget.book['kind']?.toString() == 'pdf';
    return Container(
      margin: const EdgeInsets.only(bottom: RafiqTokens.s2),
      decoration: BoxDecoration(
        color: dark ? RafiqTokens.surfaceDark : RafiqTokens.surfaceLight,
        borderRadius: BorderRadius.circular(RafiqTokens.rMd),
        boxShadow: RafiqTokens.cardShadow(dark),
      border: RafiqTokens.inkBorder(dark),
      ),
      child: SwitchListTile(
        value: _selected,
        onChanged: widget.busy
            ? null
            : (v) => widget.onToggle(
                  widget.book,
                  v,
                  (nv) => setState(() => _selected = nv),
                ),
        title: Text(widget.book['name']?.toString() ?? '',
            style: theme.textTheme.titleSmall),
        subtitle: Text(
          isPdf
              ? (detail > 0 ? 'كتاب PDF — $detail صفحة' : 'كتاب PDF')
              : (detail > 0 ? '$detail درس ووحدة' : 'كتاب مادة'),
          style: theme.textTheme.bodySmall,
        ),
        secondary: Icon(
          isPdf ? Icons.picture_as_pdf_rounded : Icons.menu_book_rounded,
          color: RafiqTokens.terracotta,
        ),
      ),
    );
  }
}
