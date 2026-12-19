import 'package:flutter/material.dart';

import '../api.dart';
import '../subject_names.dart';
import '../theme.dart';
import '../widgets.dart';
import 'home.dart';

/// مكتبة الطالب: كتبه الحقيقية من /api/books، الغلاف هو أول صفحة من
/// الـPDF نفسه (cover_url اللي السيرفر بيولّده). كتاب واحد في كل صف
/// على الجوال (قاعدة أبو حازم في الويب) وشبكة على العروض الواسعة.
/// فتح الكتاب بيودي لمجلد مادته (المجلد اللي غلافه من الكتاب ده،
/// وبعده مطابقة نوع المادة) في شجرة الوحدات والدروس الموجودة.
class LibraryTab extends StatefulWidget {
  const LibraryTab({super.key, required this.api});

  final Api api;

  @override
  State<LibraryTab> createState() => _LibraryTabState();
}

class _LibraryTabState extends State<LibraryTab> {
  late Future<List<Map<String, dynamic>>> _future;
  bool _opening = false;

  @override
  void initState() {
    super.initState();
    _future = widget.api.books();
  }

  void _reload() => setState(() => _future = widget.api.books());

  Future<void> _openBook(Map<String, dynamic> book) async {
    if (_opening) return;
    setState(() => _opening = true);
    try {
      final folders = await widget.api.folders();
      Map<String, dynamic>? target;
      final bookId = book['id']?.toString();
      for (final f in folders) {
        if (f['kind'] == 'subject' &&
            bookId != null &&
            f['cover_book_id']?.toString() == bookId) {
          target = f;
          break;
        }
      }
      if (target == null) {
        final type = book['subject_type']?.toString();
        for (final f in folders) {
          if (f['kind'] == 'subject' &&
              type != null &&
              f['subject_type']?.toString() == type) {
            target = f;
            break;
          }
        }
      }
      if (!mounted) return;
      if (target == null) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('الكتاب ده لسه مش مربوط بمادة في شجرة الدروس'),
          ),
        );
        return;
      }
      await Navigator.of(context).push(
        MaterialPageRoute(
          builder: (_) => FolderScreen(api: widget.api, folder: target!),
        ),
      );
    } catch (_) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('تعذر فتح الكتاب، حاول تاني')),
      );
    } finally {
      if (mounted) setState(() => _opening = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      child: FutureBuilder<List<Map<String, dynamic>>>(
        future: _future,
        builder: (context, snap) {
          if (snap.connectionState == ConnectionState.waiting) {
            return ListView(
              padding: const EdgeInsets.all(RafiqTokens.s5),
              children: const [
                SkeletonCard(height: 120),
                SizedBox(height: RafiqTokens.s3),
                SkeletonCard(height: 120),
                SizedBox(height: RafiqTokens.s3),
                SkeletonCard(height: 120),
              ],
            );
          }
          if (snap.hasError) {
            return EmptyState(
              icon: Icons.cloud_off_rounded,
              title: 'تعذر تحميل المكتبة',
              actionLabel: 'إعادة المحاولة',
              onAction: _reload,
            );
          }
          final books = snap.data ?? [];
          if (books.isEmpty) {
            return const EmptyState(
              icon: Icons.menu_book_rounded,
              title: 'مفيش كتب في مكتبتك لسه',
              subtitle: 'الكتب اللي ولي الأمر بيضيفها هتظهر هنا بغلافها',
            );
          }
          final width = MediaQuery.of(context).size.width;
          return RefreshIndicator(
            onRefresh: () async => _reload(),
            child: width >= 900
                ? GridView.builder(
                    padding: const EdgeInsets.all(RafiqTokens.s5),
                    gridDelegate:
                        const SliverGridDelegateWithFixedCrossAxisCount(
                      crossAxisCount: 3,
                      crossAxisSpacing: RafiqTokens.s4,
                      mainAxisSpacing: RafiqTokens.s4,
                      childAspectRatio: 0.78,
                    ),
                    itemCount: books.length,
                    itemBuilder: (_, i) => _BookGridCard(
                      api: widget.api,
                      book: books[i],
                      onTap: () => _openBook(books[i]),
                    ),
                  )
                : ListView.separated(
                    padding: const EdgeInsets.all(RafiqTokens.s5),
                    itemCount: books.length,
                    separatorBuilder: (_, __) =>
                        const SizedBox(height: RafiqTokens.s3),
                    itemBuilder: (_, i) => _BookRowCard(
                      api: widget.api,
                      book: books[i],
                      onTap: () => _openBook(books[i]),
                    ),
                  ),
          );
        },
      ),
    );
  }
}

String _bookSubject(Map<String, dynamic> book) =>
    subjectShortName(book);

Widget _coverImage(Api api, Map<String, dynamic> book,
    {required double width, required double height}) {
  final cover = book['cover_url']?.toString() ?? '';
  final title = book['title']?.toString() ?? '';
  if (cover.isEmpty) {
    return _coverFallback(title, width: width, height: height);
  }
  return ClipRRect(
    borderRadius: BorderRadius.circular(RafiqTokens.rSm),
    child: Image.network(
      api.resolveUrl(cover),
      headers: api.imageHeaders(),
      width: width,
      height: height,
      fit: BoxFit.cover,
      errorBuilder: (_, __, ___) =>
          _coverFallback(title, width: width, height: height),
      loadingBuilder: (_, child, progress) => progress == null
          ? child
          : Container(
              width: width,
              height: height,
              color: RafiqTokens.surface2Light,
              child: const Center(
                child: CircularProgressIndicator(strokeWidth: 2),
              ),
            ),
    ),
  );
}

Widget _coverFallback(String title,
    {required double width, required double height}) {
  return Container(
    width: width,
    height: height,
    decoration: BoxDecoration(
      gradient: RafiqTokens.brandGradient,
      borderRadius: BorderRadius.circular(RafiqTokens.rSm),
    ),
    child: Column(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        const Icon(Icons.menu_book_rounded, color: Colors.white, size: 30),
        const SizedBox(height: RafiqTokens.s1),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 6),
          child: Text(
            title,
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            textAlign: TextAlign.center,
            style: const TextStyle(
              color: Colors.white,
              fontSize: 11,
              fontWeight: FontWeight.w700,
            ),
          ),
        ),
      ],
    ),
  );
}

/// كارت صف واحد: غلاف + اسم المادة المختصر + اسم الكتاب + عدد الصفحات.
class _BookRowCard extends StatelessWidget {
  const _BookRowCard(
      {required this.api, required this.book, required this.onTap});

  final Api api;
  final Map<String, dynamic> book;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final dark = theme.brightness == Brightness.dark;
    final pages = (book['page_count'] as num?)?.toInt() ?? 0;
    return Container(
      decoration: BoxDecoration(
        color: dark ? RafiqTokens.surfaceDark : Colors.white,
        borderRadius: BorderRadius.circular(RafiqTokens.rLg),
        boxShadow: RafiqTokens.cardShadow(dark),
      border: RafiqTokens.inkBorder(dark),
      ),
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          borderRadius: BorderRadius.circular(RafiqTokens.rLg),
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.all(RafiqTokens.s4),
            child: Row(
              children: [
                _coverImage(api, book, width: 74, height: 100),
                const SizedBox(width: RafiqTokens.s4),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        _bookSubject(book),
                        style: theme.textTheme.titleLarge,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                      const SizedBox(height: RafiqTokens.s1),
                      Text(
                        book['title']?.toString() ?? '',
                        style: theme.textTheme.bodyMedium?.copyWith(
                          color: theme.colorScheme.onSurface.withOpacity(0.65),
                        ),
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                      ),
                      const SizedBox(height: RafiqTokens.s3),
                      Wrap(
                        spacing: RafiqTokens.s2,
                        children: [
                          if (pages > 0)
                            SoftChip(
                              label: '$pages صفحة',
                              color: RafiqTokens.teal,
                              icon: Icons.description_rounded,
                            ),
                          const SoftChip(
                            label: 'افتح الدروس',
                            color: RafiqTokens.terracotta,
                            icon: Icons.arrow_back_rounded,
                          ),
                        ],
                      ),
                    ],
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

/// كارت شبكة للعروض الواسعة: غلاف كبير فوق والبيانات تحت.
class _BookGridCard extends StatelessWidget {
  const _BookGridCard(
      {required this.api, required this.book, required this.onTap});

  final Api api;
  final Map<String, dynamic> book;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final dark = theme.brightness == Brightness.dark;
    final pages = (book['page_count'] as num?)?.toInt() ?? 0;
    return Container(
      decoration: BoxDecoration(
        color: dark ? RafiqTokens.surfaceDark : Colors.white,
        borderRadius: BorderRadius.circular(RafiqTokens.rLg),
        boxShadow: RafiqTokens.cardShadow(dark),
      border: RafiqTokens.inkBorder(dark),
      ),
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          borderRadius: BorderRadius.circular(RafiqTokens.rLg),
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.all(RafiqTokens.s4),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(
                  child: Center(
                    child: _coverImage(api, book, width: 130, height: 176),
                  ),
                ),
                const SizedBox(height: RafiqTokens.s3),
                Text(
                  _bookSubject(book),
                  style: theme.textTheme.titleMedium,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
                Text(
                  book['title']?.toString() ?? '',
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: theme.colorScheme.onSurface.withOpacity(0.65),
                  ),
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                ),
                if (pages > 0) ...[
                  const SizedBox(height: RafiqTokens.s2),
                  SoftChip(
                    label: '$pages صفحة',
                    color: RafiqTokens.teal,
                    icon: Icons.description_rounded,
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}
