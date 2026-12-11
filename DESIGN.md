# Rafiq Al-Muzakara — Design System (DESIGN.md)

Source of truth for Rafiq's visual identity, extracted from the live code
(`src/app/globals.css`, `src/app/layout.tsx`). Documentation of what exists —
new screens and edits should reuse these tokens and components instead of
inventing new colors, fonts or shadows.

## Identity

- Warm, tactile, paper-like study app for children (Arabic first, RTL),
  with a parent area in the same identity.
- `lang="ar"`, `dir="rtl"` on the root. English learning content uses
  `.font-english`.
- Physical, pressable surfaces: cards and buttons sit on a hard offset
  shadow and move when pressed, like chunky toy blocks.

## Color tokens (light)

Defined as CSS variables in `:root`:

| Token | Value | Role |
| --- | --- | --- |
| `--bg-canvas` | `#faf6ee` | Page background (warm cream) |
| `--bg-surface` | `#fffdf9` | Cards, sheets, inputs |
| `--bg-recessed` | `#f2eadb` | Recessed areas, skeleton base |
| `--border-warm` | `#e4d9c8` | Card and input borders (1.5px) |
| `--ink-primary` | `#1f242b` | Main text |
| `--ink-muted` | `#5c6370` | Secondary text |
| `--accent-terracotta` | `#c44a20` | Primary action |
| `--accent-terracotta-dark` | `#8e3414` | Primary button hard shadow |
| `--accent-teal` | `#146b5e` | Secondary action / success family |
| `--accent-teal-dark` | `#0e4e44` | Teal button hard shadow |
| `--accent-marigold` | `#e6a817` | Stars, rewards, highlights (decorative — not body text) |
| `--accent-cobalt` | `#2457a7` | Links, focus, speaking state |
| `--danger-soft` | `#c93b3b` | Errors, wrong answers |

Body background adds two soft radial washes (terracotta 5% top-start,
teal 6% top-end) over the canvas.

## Dark mode

`html[data-theme="dark"]` (per-child preference), screen only — printing
always uses the light palette. Same warm identity, darkened:

| Token | Dark value |
| --- | --- |
| `--bg-canvas` | `#171a1f` |
| `--bg-surface` | `#22262e` |
| `--bg-recessed` | `#2b3038` |
| `--border-warm` | `#3d434e` |
| `--ink-primary` | `#f2ede3` |
| `--ink-muted` | `#c6cdd8` |

Hard shadows become `#101216`; active bottom-nav item is `#ffb59d` on a
terracotta tint. `color-scheme: dark` is set.

## Typography

Loaded with `next/font/google` in `layout.tsx`:

- **Readex Pro** (`--font-readex`) — body text.
- **Cairo** (`--font-cairo`) — headings `h1`–`h4`.
- **Plus Jakarta Sans** (`--font-jakarta`) — English content
  (`.font-english`, letter-spacing `-0.01em`).

Per-child display preferences:

- `data-font-scale="large"` → root 18px; `"xlarge"` → 20px.
- `data-display-mode="kids"` enlarges questions: prompt 1.6rem/1.6,
  answer options min-height 4.25rem at 1.25rem, inputs 1.125rem;
  combined with large/xlarge the root goes to 20px/22px.

## Shape, spacing, motion

- Generous radii: cards and skeletons 1.5rem; components use
  12–28px radii, never sharp corners except print.
- Tactile card: surface bg, 1.5px warm border,
  `box-shadow: 0 3px 0 #e6dccb, 0 8px 20px -10px rgba(31,36,43,.1)`;
  interactive cards lift -2px on hover and press +1px on active.
- Tactile buttons: hard shadow `0 4px 0` in the dark accent shade,
  press translates +3px and shadow shrinks to 1px.
  Variants: `.tactile-btn-primary` (terracotta), `.tactile-btn-teal`,
  `.tactile-btn-soft` (surface + warm border).
- Motion easing everywhere: `cubic-bezier(0.16, 1, 0.3, 1)`,
  0.14–0.52s. Flip cards use 1200px perspective.
- `prefers-reduced-motion: reduce` disables transitions and the
  pulse/shake/chase/skeleton animations.

## Layout rules

- Bottom navigation: 5 equal cells, hidden at ≥1280px (laptop uses the
  sidebar/top bar so it never covers the «التالي» button); labels 14px
  and icons 22px from 768px up.
- Question screens: fixed top strip, «التالي» fixed at the bottom,
  two-column choices on tablet/laptop, one compact column on phone —
  no scrolling needed to answer.
- `overflow-x: clip` on html and body (RTL-safe, keeps sticky working);
  form controls and media can always shrink inside flex/grid rows.

## Accessibility notes

- Visible keyboard focus everywhere, one color (cobalt outline).
- Contrast (WCAG): ink on canvas 14.5:1, muted 5.6:1, white on
  terracotta 4.75:1, white on teal 6.3:1, cobalt 6.5:1 — all pass AA
  for text. Marigold on canvas is 1.95:1: decorative/reward use only,
  never text.
- Kids answer targets are ≥68px tall; keep touch targets ≥44px
  elsewhere.

## Print

A4, 12mm margins; header/nav hidden; cards flatten to white with a
light border; certificates print A4 landscape via a named page;
worksheets include a separate answer key page.
