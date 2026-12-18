# مدرسة رفيق 3D — Godot project

Godot 4.7 (GL Compatibility, web-first, thread support OFF) project for the
Rafiq 3D school. It lives inside the `rafeeq-study` repository; it is not a
separate repo. Moved here from the laptop copy at commit `27d3020`
(2026-12-17) with the owner's approval.

## Two builds, one project

- **Old school** — `scenes/Main.tscn` (`scripts/main.gd`), served at
  `/game3d/`. Unchanged behaviour; stays available with a clear switch.
- **Golden slice trial** — `scenes/Golden.tscn` (`scripts/golden_slice.gd`),
  served at `/game3d-golden/` (also `?golden=1` / `--golden`). A stylized
  courtyard corner + classroom door, animated student (walk / idle /
  celebrate) wearing their own saved appearance, the real sibling students
  in the courtyard (phases 2+3: first name, gender, coarse age band,
  appearance and level only from the server — never birth date/username;
  capped at 8 siblings, quality step-down unchanged), two courtyard
  teachers, an in-game character editor («شكلي», live preview, instant
  save), and one mission from the student's own mistake
  notebook: fixing it plants a named tree the server keeps
  (`game3d_golden_trees`), so it is still there on return. Grading, points
  and XP are server-only (`/api/game3d/golden`); the correct answer never
  reaches the game before submit. Demo mode (`?demo=1`) is labelled and
  never claims XP or a persistent tree.

The golden slice stays a trial until the children judge it on their own
devices. Performance budget: first download ≤ 18 MB (shared engine,
procedural art), 30 FPS target on a weak device, automatic quality
step-down (SettingsManager: <25 FPS for 4 s → Low; glow/fog off on Low).

## Build / export (on the laptop, where Godot lives)

```powershell
Godot_v4.7.2-stable_win64_console.exe --headless --path D:\my_app\rafeeq-study\game3d --export-release "Web" build/web/index.html
```

Zip the contents of `build/web/` at the zip root and publish to
`/var/www/game3d-golden/` on Contabo (backup the previous folder first;
never touch `/var/www/game3d/`, the study app, `data/` or `.env` for a
game-only publish). Build outputs (`build/`, `.godot/`, `shots/`) are
git-ignored and must not be committed.

## Assets & licences

See [ASSETS.md](ASSETS.md). Short version: all 3D art, characters, sounds
and UI are original and procedural (generated in code, zero download);
the only bundled asset is the Cairo font under the SIL Open Font License.
No CC0/third-party models or textures are used.
