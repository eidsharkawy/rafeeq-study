import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';

/// نظام تصميم رفيق 2026 — tokens متكاملة: ألوان وتدرجات، typography،
/// مسافات وإيقاع، زوايا، وظلال ناعمة ملوّنة. الهوية الأصلية (terracotta/teal/
/// marigold/cobalt على كريمي دافئ) محفوظة لكن بتنفيذ عصري من الصفر.
class RafiqTokens {
  // --- Brand palette ---
  static const terracotta = Color(0xFFC44A20);
  static const terracottaDeep = Color(0xFF8E3414);
  static const ember = Color(0xFFE86A33);
  static const teal = Color(0xFF146B5E);
  static const tealBright = Color(0xFF2A9D84);
  static const marigold = Color(0xFFE6A817);
  static const marigoldSoft = Color(0xFFF6C445);
  static const cobalt = Color(0xFF2457A7);
  static const plum = Color(0xFF7A4FA3);
  static const success = Color(0xFF1F9D66);
  static const danger = Color(0xFFD64541);

  // --- Gradients ---
  // روح «الاستراحة»: أسطح مسطّحة بلون واحد مشبع — مفيش تدرّجات لونية.
  // أسماء الـgradients القديمة باقية كأسماء مستعارة لألوان مسطّحة عشان
  // كل مواضع الاستخدام تاخد الروح الجديدة من غير ما تتلمس.
  static const brandGradient = LinearGradient(
    colors: [terracotta, terracotta],
  );
  static const sunGradient = LinearGradient(
    colors: [cardYellow, cardYellow],
  );
  static const tealGradient = LinearGradient(
    colors: [cardTeal, cardTeal],
  );

  // --- لوحة كروت الاستراحة المشبعة (لون مسطّح + نصّه المقرون) ---
  static const cardYellow = Color(0xFFFFC93C); // نصّه: الحبر
  static const cardTeal = Color(0xFF24C2A8); // نصّه: #14201E
  static const cardViolet = Color(0xFF6A48F0); // #7B5CFF مغقّقة درجة لـAA
  static const cardOrange = Color(0xFFFF8A3D); // نصّه: #2A1608 — أبيض ممنوع
  static const cardBlue = Color(0xFF2457A7); // أزرق أغمق من #4B7BFF لنص صغير آمن
  static const cardGreen = Color(0xFF5FD068); // نصّه: #10231A
  static const cardGold = Color(0xFFF2C14E); // نصّه: #2A1D05
  static const cardWine = Color(0xFF7A1F3D); // نصّه: أبيض كريمي
  static const cardNight = Color(0xFF1D1724); // نصّه: كريمي
  static const badgeRed = Color(0xFFE2462F);
  static const onCardTeal = Color(0xFF14201E);
  static const onCardOrange = Color(0xFF2A1608);
  static const onCardGreen = Color(0xFF10231A);
  static const onCardGold = Color(0xFF2A1D05);

  /// النص المقرون الآمن فوق لون مشبع: غامق على الفواتح/المشبعة الفاتحة،
  /// وأبيض على الغوامق فقط — بنفس أزواج الموقع الموثقة (AA).
  static Color pairedTextFor(Color bg) {
    final l = bg.computeLuminance();
    return l > 0.28 ? inkLight : Colors.white;
  }

  /// حدّ الحبر الموحّد 3px (في الداكن بينقلب كريمي زي الموقع).
  static Border inkBorder(bool dark, {double width = 3}) => Border.all(
        color: dark ? inkDark : inkLight,
        width: width,
      );

  /// ظلّ صلب منزاح بلا أي blur — توقيع الأسلوب.
  static List<BoxShadow> hardShadow(bool dark, {double offset = 5}) => [
        BoxShadow(
          color: dark ? inkDark : inkLight,
          offset: Offset(offset, offset),
          blurRadius: 0,
        ),
      ];

  // --- Surfaces (light: warm paper tiers / dark: designed warm charcoal) ---
  static const canvasLight = Color(0xFFFFF4DC);
  static const surfaceLight = Color(0xFFFFFFFF);
  static const surface2Light = Color(0xFFFFF3CF);
  static const inkLight = Color(0xFF1D1A16);
  static const inkSoftLight = Color(0xFF6A5D48);

  static const canvasDark = Color(0xFF141118);
  static const surfaceDark = Color(0xFF221D28);
  static const surface2Dark = Color(0xFF2C2534);
  static const inkDark = Color(0xFFF7EFE2);
  static const inkSoftDark = Color(0xFFB4A9BD);

  // --- Radius scale ---
  static const rSm = 16.0;
  static const rMd = 22.0;
  static const rLg = 26.0;
  static const rXl = 36.0;

  // --- Spacing rhythm (4pt grid) ---
  static const s1 = 4.0;
  static const s2 = 8.0;
  static const s3 = 12.0;
  static const s4 = 16.0;
  static const s5 = 20.0;
  static const s6 = 24.0;
  static const s8 = 32.0;
  static const s10 = 40.0;

  /// ظل ناعم ملوّن بلون العنصر نفسه — بديل الظلال الرمادية الثقيلة.
  /// ظلّ صلب بلون العنصر نفسه (بلا blur) — بديل الظلال الناعمة القديمة.
  static List<BoxShadow> softShadow(Color color, {double opacity = 0.25}) => [
        BoxShadow(
          color: color,
          blurRadius: 0,
          offset: const Offset(6, 6),
        ),
      ];
  static List<BoxShadow> cardShadow(bool dark) => hardShadow(dark);
}

/// خط عربي واضح بتدرّج مقاسات مقصود (display → caption).
TextTheme _type(TextTheme base, Color ink) {
  TextStyle st(double size, FontWeight w, {double h = 1.35}) =>
      GoogleFonts.cairo(fontSize: size, fontWeight: w, height: h, color: ink);
  return base.copyWith(
    displaySmall: st(32, FontWeight.w800, h: 1.2),
    headlineMedium: st(26, FontWeight.w800, h: 1.25),
    headlineSmall: st(22, FontWeight.w700, h: 1.3),
    titleLarge: st(19, FontWeight.w700),
    titleMedium: st(17, FontWeight.w700),
    titleSmall: st(15, FontWeight.w600),
    bodyLarge: st(17, FontWeight.w500, h: 1.55),
    bodyMedium: st(15, FontWeight.w500, h: 1.55),
    bodySmall: st(13, FontWeight.w500, h: 1.5),
    labelLarge: st(15, FontWeight.w700),
    labelMedium: st(13, FontWeight.w700),
  );
}

/// ثيمات الطالب الثلاثة من `student-themes` في الويب: ريترو (الافتراضي
/// بهوية رفيق الحالية)، كرتوني، أنمي — بتغيّر ألوان التمييز والخلفية
/// الفاتحة بس، والسطوح الداكنة بتفضل مصممة زي ما هي مع لون التمييز.
({Color primary, Color secondary, Color tertiary, Color canvasLight})
    studentThemePalette(String id) {
  switch (id) {
    case 'cartoon':
      return (
        primary: const Color(0xFF0274BD),
        secondary: const Color(0xFFD92B4B),
        tertiary: const Color(0xFFFACC15),
        canvasLight: const Color(0xFFEBF7FF),
      );
    case 'anime':
      return (
        primary: const Color(0xFF6240D9),
        secondary: const Color(0xFFD93678),
        tertiary: const Color(0xFF38BDF8),
        canvasLight: const Color(0xFFF5F3FF),
      );
    default:
      return (
        primary: RafiqTokens.terracotta,
        secondary: RafiqTokens.teal,
        tertiary: RafiqTokens.marigold,
        canvasLight: RafiqTokens.canvasLight,
      );
  }
}

ThemeData rafiqTheme(Brightness brightness, {String studentTheme = 'retro'}) {
  final dark = brightness == Brightness.dark;
  final ink = dark ? RafiqTokens.inkDark : RafiqTokens.inkLight;
  final surface = dark ? RafiqTokens.surfaceDark : RafiqTokens.surfaceLight;
  final palette = studentThemePalette(studentTheme);
  final scheme = ColorScheme.fromSeed(
    seedColor: palette.primary,
    brightness: brightness,
    primary: palette.primary,
    onPrimary: Colors.white,
    secondary: palette.secondary,
    tertiary: palette.tertiary,
    surface: surface,
    onSurface: ink,
    error: RafiqTokens.danger,
  );
  final base = ThemeData(
    useMaterial3: true,
    colorScheme: scheme,
    scaffoldBackgroundColor:
        dark ? RafiqTokens.canvasDark : palette.canvasLight,
    splashFactory: InkSparkle.splashFactory,
  );
  return base.copyWith(
    textTheme: _type(base.textTheme, ink),
    appBarTheme: AppBarTheme(
      backgroundColor: Colors.transparent,
      elevation: 0,
      scrolledUnderElevation: 0,
      centerTitle: false,
      titleTextStyle: GoogleFonts.cairo(
        fontSize: 20,
        fontWeight: FontWeight.w800,
        color: ink,
      ),
      iconTheme: IconThemeData(color: ink),
    ),
    cardTheme: CardThemeData(
      elevation: 0,
      color: surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(RafiqTokens.rMd),
      ),
    ),
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: surface,
      elevation: 0,
      height: 68,
      indicatorColor: RafiqTokens.cardYellow,
      labelTextStyle: WidgetStatePropertyAll(
        GoogleFonts.cairo(fontSize: 12.5, fontWeight: FontWeight.w700),
      ),
      iconTheme: WidgetStateProperty.resolveWith(
        (states) => IconThemeData(
          color: states.contains(WidgetState.selected)
              ? RafiqTokens.inkLight
              : (dark ? RafiqTokens.inkSoftDark : RafiqTokens.inkSoftLight),
        ),
      ),
    ),
    navigationRailTheme: NavigationRailThemeData(
      backgroundColor: surface,
      indicatorColor: palette.primary.withOpacity(dark ? 0.35 : 0.14),
      selectedIconTheme: IconThemeData(color: palette.primary),
      selectedLabelTextStyle:
          GoogleFonts.cairo(fontWeight: FontWeight.w700, fontSize: 13),
      unselectedLabelTextStyle: GoogleFonts.cairo(fontSize: 13),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: surface,
      contentPadding: const EdgeInsets.symmetric(horizontal: 18, vertical: 16),
      hintStyle: GoogleFonts.cairo(
        color: dark ? RafiqTokens.inkSoftDark : RafiqTokens.inkSoftLight,
      ),
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(RafiqTokens.rSm + 4),
        borderSide: BorderSide.none,
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(RafiqTokens.rSm + 4),
        borderSide: BorderSide(
          color: (dark ? Colors.white : Colors.black).withOpacity(0.08),
        ),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(RafiqTokens.rSm + 4),
        borderSide: BorderSide(color: palette.primary, width: 2),
      ),
    ),
    snackBarTheme: SnackBarThemeData(
      behavior: SnackBarBehavior.floating,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      contentTextStyle: GoogleFonts.cairo(fontWeight: FontWeight.w600),
    ),
    progressIndicatorTheme: ProgressIndicatorThemeData(
      color: palette.primary,
    ),
  );
}

/// لون وتدرج وأيقونة مادة حسب subject_type القادم من الـAPI.
({Color color, Gradient gradient, IconData icon}) subjectStyle(String? type) {
  switch (type) {
    // ألوان مواد مسطّحة مشبعة من لوحة الاستراحة — الـgradient هنا لون
    // واحد ثابت (بلا تدرّج)، والـcolor هو الدرجة الغامقة الآمنة للنصوص
    // والأيقونات الصغيرة على الأسطح الفاتحة.
    case 'english':
      return (
        color: RafiqTokens.cobalt,
        gradient: const LinearGradient(
          colors: [RafiqTokens.cardBlue, RafiqTokens.cardBlue],
        ),
        icon: Icons.translate_rounded,
      );
    case 'arabic':
      return (
        color: RafiqTokens.terracotta,
        gradient: const LinearGradient(
          colors: [RafiqTokens.cardOrange, RafiqTokens.cardOrange],
        ),
        icon: Icons.menu_book_rounded,
      );
    case 'science':
      return (
        color: RafiqTokens.teal,
        gradient: RafiqTokens.tealGradient,
        icon: Icons.science_rounded,
      );
    case 'math':
      return (
        color: RafiqTokens.plum,
        gradient: const LinearGradient(
          colors: [RafiqTokens.cardViolet, RafiqTokens.cardViolet],
        ),
        icon: Icons.calculate_rounded,
      );
    case 'social':
      return (
        color: const Color(0xFFA66F00),
        gradient: const LinearGradient(
          colors: [RafiqTokens.cardGold, RafiqTokens.cardGold],
        ),
        icon: Icons.public_rounded,
      );
    case 'religion':
      return (
        color: RafiqTokens.teal,
        gradient: const LinearGradient(
          colors: [RafiqTokens.cardGreen, RafiqTokens.cardGreen],
        ),
        icon: Icons.mosque_rounded,
      );
    default:
      return (
        color: RafiqTokens.marigold,
        gradient: RafiqTokens.sunGradient,
        icon: Icons.auto_stories_rounded,
      );
  }
}
