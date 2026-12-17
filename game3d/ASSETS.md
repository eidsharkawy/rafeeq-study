# Assets & licences — مدرسة رفيق 3D

| Asset | Source | Licence |
|---|---|---|
| All 3D geometry (school, multi-subject wing, themed classrooms, courtyard, fountain, flagpole, trees, NPCs, student, props) | Original, generated procedurally in GDScript (`scripts/*.gd`, including `scripts/golden_slice.gd` and `scripts/golden_classroom_builder.gd`) | Project's own work; no third-party assets |
| Materials, procedural surface textures (64×64 in-memory wood grain, plaster, terrazzo ImageTextures), HDR lighting, sky, sunbeams, particles | Procedural in code (`StandardMaterial3D` / `ProceduralSkyMaterial` / `ImageTexture`) | Project's own work |
| Sound effects | Synthesized in code (`scripts/audio_synth.gd`, AudioStreamWAV) | Project's own work |
| `fonts/Cairo.ttf` | Cairo typeface (Google Fonts) | SIL Open Font License 1.1 — full text in `fonts/OFL.txt`, kept beside the font as required |
| Godot Engine 4.7 | godotengine.org | MIT License (engine + export templates; not vendored in this repo) |

No CC0, CC-BY, stock, or marketplace models/textures/audio are used, so
there are no attribution obligations beyond the Cairo OFL notice above.
If external assets are ever added, record name, source URL, licence and
attribution here before committing them, and keep each file small enough
for the ≤18 MB first-download budget.
