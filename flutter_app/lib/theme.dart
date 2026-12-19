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
  static const brandGradient = LinearGradient(
    begin: Alignment.topRight,
    end: Alignment.bottomLeft,
    colors: [ember, terracotta, terracottaDeep],
  );
  static const sunGradient = LinearGradient(
    begin: Alignment.topRight,
    end: Alignment.bottomLeft,
    colors: [marigoldSoft, marigold],
  );
  static const tealGradient = LinearGradient(
    begin: Alignment.topRight,
    end: Alignment.bottomLeft,
    colors: [tealBright, teal],
  );

  // --- Surfaces (light: warm paper tiers / dark: designed warm charcoal) ---
  static const canvasLight = Color(0xFFFAF5EC);
  static const surfaceLight = Color(0xFFFFFDF8);
  static const surface2Light = Color(0xFFF3EAD9);
  static const inkLight = Color(0xFF2B211A);
  static const inkSoftLight = Color(0xFF6E5F52);

  static const canvasDark = Color(0xFF14161B);
  static const surfaceDark = Color(0xFF1E2129);
  static const surface2Dark = Color(0xFF282C36);
  static const inkDark = Color(0xFFF5EFE6);
  static const inkSoftDark = Color(0xFFB9AE9F);

  // --- Radius scale ---
  static const rSm = 14.0;
  static const rMd = 20.0;
  static const rLg = 28.0;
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
  static List<BoxShadow> softShadow(Color color, {double opacity = 0.25}) => [
        BoxShadow(
          color: color.withOpacity(opacity),
          blurRadius: 24,
          offset: const Offset(0, 10),
        ),
      ];
  static List<BoxShadow> cardShadow(bool dark) => [
        BoxShadow(
          color: Colors.black.withOpacity(dark ? 0.35 : 0.06),
          blurRadius: 20,
          offset: const Offset(0, 6),
        ),
      ];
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

ThemeData rafiqTheme(Brightness brightness) {
  final dark = brightness == Brightness.dark;
  final ink = dark ? RafiqTokens.inkDark : RafiqTokens.inkLight;
  final surface = dark ? RafiqTokens.surfaceDark : RafiqTokens.surfaceLight;
  final scheme = ColorScheme.fromSeed(
    seedColor: RafiqTokens.terracotta,
    brightness: brightness,
    primary: RafiqTokens.terracotta,
    onPrimary: Colors.white,
    secondary: RafiqTokens.teal,
    tertiary: RafiqTokens.marigold,
    surface: surface,
    onSurface: ink,
    error: RafiqTokens.danger,
  );
  final base = ThemeData(
    useMaterial3: true,
    colorScheme: scheme,
    scaffoldBackgroundColor:
        dark ? RafiqTokens.canvasDark : RafiqTokens.canvasLight,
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
      indicatorColor: RafiqTokens.terracotta.withOpacity(dark ? 0.35 : 0.14),
      labelTextStyle: WidgetStatePropertyAll(
        GoogleFonts.cairo(fontSize: 12.5, fontWeight: FontWeight.w700),
      ),
      iconTheme: WidgetStateProperty.resolveWith(
        (states) => IconThemeData(
          color: states.contains(WidgetState.selected)
              ? RafiqTokens.terracotta
              : (dark ? RafiqTokens.inkSoftDark : RafiqTokens.inkSoftLight),
        ),
      ),
    ),
    navigationRailTheme: NavigationRailThemeData(
      backgroundColor: surface,
      indicatorColor: RafiqTokens.terracotta.withOpacity(dark ? 0.35 : 0.14),
      selectedIconTheme: const IconThemeData(color: RafiqTokens.terracotta),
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
        borderSide: const BorderSide(color: RafiqTokens.terracotta, width: 2),
      ),
    ),
    snackBarTheme: SnackBarThemeData(
      behavior: SnackBarBehavior.floating,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      contentTextStyle: GoogleFonts.cairo(fontWeight: FontWeight.w600),
    ),
    progressIndicatorTheme: const ProgressIndicatorThemeData(
      color: RafiqTokens.terracotta,
    ),
  );
}

/// لون وتدرج وأيقونة مادة حسب subject_type القادم من الـAPI.
({Color color, Gradient gradient, IconData icon}) subjectStyle(String? type) {
  switch (type) {
    case 'english':
      return (
        color: RafiqTokens.cobalt,
        gradient: const LinearGradient(
          colors: [Color(0xFF4A7FD4), RafiqTokens.cobalt],
          begin: Alignment.topRight,
          end: Alignment.bottomLeft,
        ),
        icon: Icons.translate_rounded,
      );
    case 'arabic':
      return (
        color: RafiqTokens.terracotta,
        gradient: RafiqTokens.brandGradient,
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
          colors: [Color(0xFF9B6BC7), RafiqTokens.plum],
          begin: Alignment.topRight,
          end: Alignment.bottomLeft,
        ),
        icon: Icons.calculate_rounded,
      );
    case 'social':
      return (
        color: const Color(0xFFA66F00),
        gradient: const LinearGradient(
          colors: [Color(0xFFD29A26), Color(0xFFA66F00)],
          begin: Alignment.topRight,
          end: Alignment.bottomLeft,
        ),
        icon: Icons.public_rounded,
      );
    default:
      return (
        color: RafiqTokens.marigold,
        gradient: RafiqTokens.sunGradient,
        icon: Icons.auto_stories_rounded,
      );
  }
}
