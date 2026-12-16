# THEMES-REPORT — Student Themes (`retro` / `cartoon` / `anime`)

- **Branch:** `feat/student-themes` (branched from `main` @ `22e7d6d`; local commit only — NOT pushed, merged, or deployed)
- **Date:** 2026-12-16
- **Feature scope:** Student-selectable visual & character themes (`retro` default / `cartoon` / `anime`) with 100% original inline SVG characters, full dark-mode support across all 6 combinations, per-student server persistence, and full outfit/accessory/chase integration.

---

## 1. Pre-Coding Study Findings

1. **Character & avatar architecture:**
   - `src/components/learn/RafiqFace.tsx` wraps `src/components/learn/RafiqAvatar.tsx`, forwarding `mood` (`"thinking" | "happy" | "sad"`), `pose` (`"idle" | "celebrate" | "encourage" | "point"`), `idle`, and `showChild`. Mood transitions trigger WebAudio feedback + throttled confetti and dispatch `rafiq:mood` to `FloatingCompanion`.
   - `src/components/learn/RafiqAvatar.tsx` renders the active child's companion (`character`: `"boy"` default / `"girl"`) with raster WebP artwork in `assets/` and `assets/outfits/` (default hoodie + `outfit-ball` black/emerald-green jersey, `outfit-rocket` white hoodie, `outfit-palette` brown hoodie), plus percentage-anchored SVG accessory overlays (`hat-cap`, `hat-crown`, `hat-grad`, `hat-party`, `glasses-cool`, `glasses-star`) driven by `anchorsFor` / `accessoryBox` in `src/lib/rafiq-companion-core.ts`.
   - Existing `Rafiqa` presentation: warm Egyptian girl with center-parted brown hair, twin braided pigtails tied with pink bows, eyelashes, freckles, and modest long-sleeve top/hoodie. Both new themes preserve this exact presentation while transforming the art style.
   - `src/components/FloatingCompanion.tsx`, `src/components/RafiqState.tsx`, `src/components/RewardsCelebration.tsx`, `src/components/LevelsMapCard.tsx`, `src/components/GuidedTour.tsx`, `src/components/learn/ChoiceQuestion.tsx`, and `src/app/store/page.tsx` all render characters through `RafiqAvatar` / `RafiqFace`, so upgrading `RafiqAvatar` themes every student screen automatically without screen duplication.
   - `src/components/learn/BattleArena.tsx` + `src/components/learn/BattleCharacters.tsx`: WAAPI chase animation targets `[data-leg]`, `[data-hammer]`, `[data-flip]`, `[data-dust]`, `[data-speedline]`, `[data-impact]`. Existing test `src/lib/__tests__/cat-mouse-chase.test.ts` requires keeping `MouseArt`, `CatArt`, and WAAPI markers and forbids importing/rendering `<RafiqAvatar` directly inside `BattleArena.tsx`.
   - `src/components/ChildAvatarBadge.tsx` (`src/lib/child-avatars.ts`): renders 8 child animal/object badges (`lion`, `fox`, `panda`, `butterfly`, `rocket`, `star`, `dolphin`, `owl`) plus 2 character badges (`rafiq`, `rafiqa`).
   - `src/components/RafiqBrandMark.tsx`: header & public medallion showing Rafiq's face.
2. **Dark mode, fonts, and display-prefs storage:**
   - Dark mode already uses `html[data-theme="dark"]` in `src/app/globals.css` (and `theme: "light" | "dark"` in `AppProvider.tsx`, tested by `src/lib/__tests__/responsive-nav.test.ts`).
   - Fonts already loaded via `next/font/google` in `src/app/layout.tsx`: `Cairo`, `Readex_Pro`, `Plus_Jakarta_Sans` (reused; zero extra webfont downloads added).
   - Per-student display preferences already live in SQLite table `child_display_prefs` (`src/lib/eight-ideas.ts`, exposed via `GET/PUT /api/display-prefs/route.ts`), storing `theme`, `font_scale`, `companion`, and `character` per `child_id` with additive `PRAGMA table_info` column checks.
   - Student settings («إعداداتي وشكل التطبيق والصوت») live in `src/app/levels/page.tsx`.
3. **Baseline test runner:**
   - `package.json` runs `vitest run` (`vitest.config.ts`, Node environment). As documented in `RETRO-COVER-REPORT.md`, running `npx vitest run --testTimeout=30000 --hookTimeout=30000 --maxWorkers=4` avoids NTFS SQLite WAL contention timeouts on Windows; baseline was 74 files / 686 tests passing.

---

## 2. Storage, Scoping & Design-System Architecture

- **HTML root attribute:** Kept existing `html[data-theme="light"|"dark"]` untouched for dark mode, and added `html[data-student-theme="retro"|"cartoon"|"anime"]` managed by `AppProvider.tsx`. This guarantees zero collision with existing dark-mode styles/tests and clean composition of all 6 combinations:
  - `retro` + light / dark (100% unchanged from `main`)
  - `cartoon` + light / dark
  - `anime` + light / dark
- **Per-student persistence (`src/lib/eight-ideas.ts` + `src/app/api/display-prefs/route.ts`):**
  - Additive, idempotent schema update on `child_display_prefs`: `student_theme TEXT NOT NULL DEFAULT 'retro'` in `CREATE TABLE IF NOT EXISTS` plus guarded `ALTER TABLE child_display_prefs ADD COLUMN student_theme TEXT NOT NULL DEFAULT 'retro'` via `PRAGMA table_info(child_display_prefs)` when migrating older DBs.
  - Server validates `studentTheme` on `PUT /api/display-prefs` via `parseStudentTheme()` (`retro | cartoon | anime`; invalid or missing normalizes to `retro`). Omitting `studentTheme` preserves the student's existing choice when toggling dark mode, font scale, companion mode, or character.
  - Client uses server value as source of truth and a per-student `localStorage` cache (`rafiq-student-theme:${activeChildId}`) solely to prevent flash on reload for the same student; switching students never reuses another student's cache, and logout immediately resets to `retro`.
  - Selecting a theme applies optimistically so the entire settings screen re-themes immediately; if `PUT /api/display-prefs` fails or rejects, `applyStudentThemeSelection()` reverts the UI and cache back to the previous theme and displays an accessible `role="alert"` Arabic error banner.
- **Route scoping (`src/lib/student-themes.ts`):**
  - `resolveEffectiveStudentTheme()` applies the saved theme ONLY when a child is active on student routes. Parent dashboard (`/parent`), teacher routes (`/teacher`), login/public/legal routes (`/login`, `/privacy`, `/terms`, `/delete-account`, `/offline`), and logged-out states always resolve to `retro`.
- **CSS tokens (`src/app/globals.css`, screen-only):**
  - **Cartoon:** sunny cream canvas (`#FFFDF0`), crisp dark-navy comic card outlines (`2.5px solid #2B3B59`) with chunky hard comic shadows (`0 5px 0 0 #2B3B59`), tangerine primary (`#D94A08`), vibrant teal (`#0D8577`), sunny yellow recessed accents (`#FFF3C4`). Dark mode uses deep comic navy (`#131826` / `#1E263B` / `#293450`) with high-contrast text (`#F7F9FF`) and dark battle-strip styling.
  - **Anime:** soft sky-lavender canvas (`#F5F3FF`) with delicate sakura/indigo radial washes, cel-shaded card gradients (`#C4B5FD` border, soft violet shadow), royal anime violet gradient CTAs (`#724EF2` -> `#5B38D1`), anime cyan-teal secondary (`#0D7C7B`). Dark mode uses starry twilight indigo (`#121024` / `#1C1936` / `#27224A`) with moonlight text (`#F4F1FF`) and dark battle-strip styling.
  - Print styles and `.rafiq-qfit` no-scroll question layout metrics remain untouched.

---

## 3. Character Design Notes & Iteration

All new characters are 100% original inline SVG components in `src/components/learn/ThemedRafiqArt.tsx` (viewBox `0 0 240 260`), with zero copyrighted designs or lookalikes and zero fallback to retro art inside cartoon or anime:

- **Cartoon Rafiq & Rafiqa (`data-character-art="cartoon"`):**
  - Big round head, thick uniform dark outlines (`4.5px`), bright flat pop colors, rosy oval cheeks, freckles.
  - **Boy (`رفيق`):** bouncy curly hair tuft crown + cheerful blue star hoodie.
  - **Girl (`رفيقة`):** center-parted chestnut hair + twin chunky cartoon braided pigtails with pink bows + cartoon eyelashes (preserving existing Rafiqa presentation).
- **Anime Rafiq & Rafiqa (`data-character-art="anime"`):**
  - Sculpted jawline, crisp dark-indigo lineart (`2.5px`), 2-tone cel shading on neck/jaw/jacket, large layered-iris eyes with jewel gradient + dual specular catchlights, diagonal anime blush lines, floating 4-point sparkles.
  - **Boy (`رفيق`):** dynamic layered spiky hair with ahoge crown spike + amber-topaz irises + original navy school blazer, white shirt, teal/gold tie, and gold star pin.
  - **Girl (`رفيقة`):** sleek center-parted flowing bangs + twin forward-draped anime braids with sakura ribbons + luminous amethyst-rose irises + modest long-sleeve indigo school cardigan, white Peter-Pan collar, sakura ribbon tie, and gold star pin.
- **Expressions (`thinking` / `happy` / `sad`) verified readable at 48px:**
  - `thinking`: asymmetric brows, pupils/irises glancing up-right, thoughtful mouth, hand-to-chin pose, and crisp thought bubble (`؟`).
  - `happy`: lifted brows, bright eyes, big open smile with teeth + tongue, raised waving hand (and extra sparkles in anime).
  - `sad`: upturned worried brows, half-lidded watery eyes with glistening cyan teardrop, downturned frown, and tucked/crossed arms.
- **Outfits, Accessories & Chase:**
  - `outfit-ball` renders the exact black (`#1B1E23`) and emerald-green (`#1FA87A` / `#24B485`) vertical-striped football jersey in both `cartoon` and `anime` (and in `ThemedBattleHeroArt`).
  - `outfit-rocket` and `outfit-palette` render full-garment themed outfits in both styles.
  - Store hats and glasses anchor precisely via `CARTOON_ANCHORS` and `ANIME_ANCHORS` in `src/lib/rafiq-companion-core.ts`.
  - `BattleCharacters.tsx` adds `ThemedBattleHeroArt` (running cartoon mallet hero / anime star-baton hero with WAAPI `[data-leg]` and `[data-hammer]`) wired in `BattleArena.tsx` while leaving Meshret the cat, chase mechanics, and `cat-mouse-chase.test.ts` untouched.
  - `ChildAvatarBadge.tsx`: follows the active student theme when the badge shows `rafiq` or `rafiqa`; leaves child animal/object badges (`🦁`, `🦊`, etc.) untouched as the child's own badge.
  - `RafiqBrandMark.tsx`: follows the active student theme in the student header medallion and stays `retro` on parent/public/login pages.
- **Self-review iteration applied before finishing:**
  1. Fixed thinking-pose sleeve layering so outer ink outline renders behind the inner sleeve color (eliminated center stroke artifact in both cartoon and anime).
  2. Made anime iris `<linearGradient>` IDs unique per `(character, mood, outfit, useId)` so Rafiqa's amethyst-rose anime eyes never collide with Rafiq's amber-topaz gradient when both render on the same screen.
  3. Repositioned anime happy sparkles clear of the waving fingers, refined anime bangs and football jersey collars, and tightened the 3-card mobile layout in `StudentThemePicker`.
  4. Caught and fixed light-cream inline battle-strip background contrast in `cartoon+dark` and `anime+dark` via `.rafiq-battle-strip` dark overrides in `globals.css`.

---

## 4. Files Changed

| File | Change |
| --- | --- |
| `src/lib/student-themes.ts` | New pure module: theme IDs, metadata/swatches, `parseStudentTheme`, route scoping (`resolveEffectiveStudentTheme`), per-student cache key, and `applyStudentThemeSelection` optimistic/revert helper. |
| `src/lib/eight-ideas.ts` | Additive `student_theme` column in `child_display_prefs` (idempotent `PRAGMA` migration + DDL) and `getDisplayPrefs`/`setDisplayPrefs` support. |
| `src/app/api/display-prefs/route.ts` | Server-side validation of `studentTheme` on `PUT` (invalid => `retro`) and round-trip persistence. |
| `src/components/AppProvider.tsx` | Added `studentTheme` + `setStudentTheme`, sets `document.documentElement.dataset.studentTheme`, per-student cache, route scoping, logout reset, and revert-on-failure. |
| `src/app/globals.css` | Added screen-only token & surface rules for `cartoon` (light+dark) and `anime` (light+dark) without touching `retro` or print/no-scroll rules. |
| `src/components/learn/ThemedRafiqArt.tsx` | New 100% original inline SVG character art for Cartoon & Anime (boy/girl × thinking/happy/sad × default & store outfits + `headOnly` crop). |
| `src/lib/rafiq-companion-core.ts` | Added `CARTOON_ANCHORS` / `ANIME_ANCHORS` and optional `studentTheme` parameter to `anchorsFor` and `accessoryBox`. |
| `src/components/learn/RafiqAvatar.tsx` | Renders `ThemedRafiqArt` for `cartoon`/`anime`, passes `effectiveTheme` to anchors/accessories, supports optional `studentTheme` override. |
| `src/components/learn/RafiqFace.tsx` | Keeps existing API unchanged; passes optional `character`/`studentTheme` through to `RafiqAvatar`. |
| `src/components/learn/BattleCharacters.tsx` | Added `ThemedBattleHeroArt` for cartoon & anime running chase heroes (boy/girl, crown, dizzy, black/green football jersey). |
| `src/components/learn/BattleArena.tsx` | Uses `ThemedBattleHeroArt` when student theme is `cartoon`/`anime` on default chase; keeps `MouseArt`, `CatArt`, and chase mechanics intact. |
| `src/components/ChildAvatarBadge.tsx` | Themes `rafiq`/`rafiqa` badges to match active student theme; preserves child's own animal/object badges unchanged. |
| `src/components/RafiqBrandMark.tsx` | Themes student header brand medallion to match active student theme; stays `retro` on parent/public/login pages. |
| `src/components/StudentThemePicker.tsx` | New accessible «مظهر رفيق» picker with 3 preview cards (both characters, mini palette strip, «المستخدم الآن» badge, `aria-pressed`, error alert). |
| `src/app/levels/page.tsx` | Added `<StudentThemePicker />` inside «إعداداتي وشكل التطبيق والصوت». |
| `src/lib/__tests__/student-themes.test.ts` | Added 13 unit tests covering validation, scoping, per-student DB round-trip, optimistic apply+revert, SVG art/expressions/outfits, accessory anchoring, battle heroes, dark+theme CSS, and settings accessibility. |
| `THEMES-REPORT.md` | This report. |

---

## 5. Verification Results

### Unit Tests
- **Command:** `npx vitest run --testTimeout=30000 --hookTimeout=30000 --maxWorkers=4`
- **Result:** **75/75 test files passed — 699/699 tests passed (0 failed, 0 skipped)** in 107.15s.
- **Delta:** 686 baseline + 13 new tests in `src/lib/__tests__/student-themes.test.ts` = **699/699** (zero regressions).

### TypeScript Check
- **Command:** `npx tsc --noEmit`
- **Result:** **Passed (exit code 0, 0 errors)**.

### Production Build
- **Command:** `npm run build`
- **Result:** **Passed (exit code 0)** — compiled cleanly in 7.6s, TypeScript finished in 2.7s, 119/119 static pages generated. (Only the 11 pre-existing Turbopack dynamic-filesystem tracing warnings in `edge-tts.ts` / `media-storage.ts` / `youtube.ts`, unrelated to this branch.)

### Programmatic Horizontal Overflow & Scoping Check (Playwright)
- **Matrix:** 3 screens (`/` home, `/levels` settings, `/play/demo-unit-adapt/subject-quiz` question) × 4 widths (`320`, `390`, `768`, `1280`) × 2 modes (`light`, `dark`) × 3 themes (`retro`, `cartoon`, `anime`) = **72 checks**.
- **Result:** **72/72 passed — 0 failures, max overflow = 0px**.
- **Parent route isolation check:** Navigating to `/parent` while the active demo student had `anime` saved confirmed `document.documentElement.dataset.studentTheme === "retro"`.

---

## 6. Visual Proof Screenshots (`themes-shots/`, untracked)

Captured with Playwright against a local production server (`next start -p 3199`) backed by an isolated temporary SQLite DB with 100% invented Arabic demo data (**آدم**, **سلمى**, Grade 4 Science):

- **Character sheets (boy + girl × thinking / happy / sad / black-green football jersey, full size + 48px readability preview):**
  - `themes-shots/sheet-retro.png`
  - `themes-shots/sheet-cartoon.png`
  - `themes-shots/sheet-anime.png`
- **Settings screen («إعداداتي» / «مظهر رفيق», 390px, each theme active in turn):**
  - `themes-shots/settings-retro-390.png`
  - `themes-shots/settings-cartoon-390.png`
  - `themes-shots/settings-anime-390.png`
- **Student home & question screens in Cartoon and Anime (390px, light + dark):**
  - `themes-shots/home-cartoon-390-light.png`
  - `themes-shots/home-anime-390-light.png`
  - `themes-shots/question-cartoon-390-light.png`
  - `themes-shots/question-anime-390-light.png`
  - `themes-shots/home-cartoon-390-dark.png`
  - `themes-shots/home-anime-390-dark.png`
  - `themes-shots/question-cartoon-390-dark.png`
  - `themes-shots/question-anime-390-dark.png`

---

## 7. Known Limits & Preserved Boundaries

1. **Windows test runner concurrency:** Default unbounded `npm test` (`vitest run` with 5000ms timeout) still suffers Windows NTFS SQLite WAL contention on existing DB tests (pre-existing behavior documented in `RETRO-COVER-REPORT.md`); running with `--testTimeout=30000 --hookTimeout=30000 --maxWorkers=4` passes all 699/699 deterministically.
2. **Playwright binary version:** The global Playwright package expects Chromium build `1259`, whereas the pre-installed browser cache on this laptop is `chromium-1255`; screenshots and overflow checks were run via the pre-installed `chromium-1255/chrome-win64/chrome.exe` with zero downloads.
3. **Preserved untouched:** `.env`, `data/`, `TASK*.md`, `quizkg-5417108.bundle`, `retro-shots/`, `store-assets-retro/`, `RETRO-COVER-REPORT.md`, and teacher/classes feature flag (remains OFF). `themes-shots/` is left untracked and excluded from the commit. Nothing was pushed, merged, or deployed.


---

## Fix round (Muse review)

Addressed all 5 visual-review findings on `feat/student-themes` while leaving retro/anime palettes, character face artwork, and teacher flag untouched:

### Changes Applied
1. **Cartoon palette distinct from retro (`src/app/globals.css`, `src/lib/student-themes.ts`, `src/components/RafiqBrandMark.tsx`):**
   - **Cartoon light:** pale sky canvas (`#EBF7FF`), crisp white cards with thick navy comic outlines & hard shadows (`#1E325C`), vivid sky-blue primary CTA (`#0274BD` with `#FFFFFF` text, 4.96:1 WCAG AA), coral-red accent (`#D92B4B` with `#FFFFFF` text, 4.78:1 WCAG AA), sunny yellow recessed accents (`#FFF0A8` / `#FACC15`), sky-white battle strip, and vivid sky-blue brand medallion with navy hard shadow.
   - **Cartoon dark:** deep comic navy (`#0F172A` / `#1B2742` / `#263659`) with sky-blue borders (`#4B7EC2` / `#5588CF`), vivid sky-blue primary CTA (`#0277C8` with `#FFFFFF` text, 4.69:1 AA — zero tangerine), bright sky/coral accents (`#60C8FF` / `#FF758F`), and sky-blue active bottom nav tab.
   - **Picker swatches & stage:** updated cartoon swatches to `["#EBF7FF", "#0274BD", "#D92B4B", "#FACC15"]` and stage backdrop to pale sky (`#DFF2FF`, `#1E325C` border). Retro and anime palettes unchanged.
2. **Header student chip & student-shell avatars (`src/components/ChildAvatarBadge.tsx`):**
   - Replaced hardcoded retro terracotta ring (`#C44A20`) and cream backdrop (`#FAF6EE`) on `rafiq`/`rafiqa` badges with theme-matched rings & backgrounds (`cartoon`: `#DFF2FF` / `#0274BD` for Rafiq, `#FFE4EC` / `#D92B4B` for Rafiqa; `anime`: `#EFEAFF` / `#6240D9` for Rafiq, `#FCE7F3` / `#D93678` for Rafiqa) while keeping retro unchanged.
3. **Question-screen `showChild` badge (`src/components/learn/RafiqAvatar.tsx`):**
   - In `cartoon`/`anime`, suppressed the redundant duplicate mini-head badge when the child's avatar matches the active companion character (`rafiq` on boy / `rafiqa` on girl), and cleanly offset distinct child badges (`bottom: -6%`, `insetInlineStart: -10%`, surface halo ring). Retro theme unchanged.
4. **Floating companion speech bubble (`src/components/FloatingCompanion.tsx`):**
   - Replaced the overlapping `absolute -top-3 -start-3` close button (which clipped the opening Arabic letters) with an inline flex layout and viewport-clamped width (`max-w-[min(228px,calc(100vw-24px))]`, `end-3 sm:end-4`). Verified fully inside the viewport at 320px and 390px across all 3 themes (`left: 14px`, `right: 242px`, `bottom: 667–668px` well above the bottom nav at `759–764px`).
5. **Compact settings preview cards (`src/components/StudentThemePicker.tsx`):**
   - Tightened preview stage padding and mobile character size (`w-[48px] sm:w-[68px]`) and moved the «المستخدم الآن» badge inline with the theme title. At 390×844, each card is 168px tall (>=44px touch target) and all 3 cards (`bottom: 370 / 548 / 725px`) fit cleanly above the bottom nav (`759px`), with 0px overflow at 320px.
6. **Unit tests (`src/lib/__tests__/student-themes.test.ts`):**
   - Added 2 regression tests covering the new cartoon palette/swatches, themed `ChildAvatarBadge`, non-overlapping question badge, bubble clamping, and compact picker cards.

### Verification Results
- **TypeScript (`npx tsc --noEmit`):** Passed (exit code 0, 0 errors).
- **Unit tests (`npx vitest run --testTimeout=30000 --hookTimeout=30000 --maxWorkers=4`):** **75/75 test files passed — 701/701 tests passed (0 failed, 0 skipped)** in 108.62s.
- **Production build (`npm run build`):** Passed (exit code 0; compiled in 5.2s, TypeScript 2.5s, 119/119 static pages generated; only the 11 pre-existing Turbopack dynamic-filesystem tracing warnings).
- **Overflow matrix (Playwright, 72 combos: 3 screens × 4 widths × 2 modes × 3 themes):** **72/72 passed — 0 failures, max overflow = 0px**. Parent route isolation confirmed (`data-student-theme === "retro"` on `/parent`).
- **Recaptured screenshots (`themes-shots/`, untracked, demo data only):**
  - `settings-retro-390.png`, `settings-cartoon-390.png`, `settings-anime-390.png`
  - `home-cartoon-390-light.png`, `home-cartoon-390-dark.png`, `home-anime-390-light.png`, `home-anime-390-dark.png`
  - `question-cartoon-390-light.png`, `question-cartoon-390-dark.png`, `question-anime-390-light.png`, `question-anime-390-dark.png`
