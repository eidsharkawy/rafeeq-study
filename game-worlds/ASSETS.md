# Assets & licences — مختبر حي (game-worlds)

| Asset | Source | Licence |
|---|---|---|
| All 3D geometry (living science lab, 3 experiment stations, mistake cave + monster, tanks, test tubes, NPCs, student, props) | Original, generated procedurally in GDScript (`scripts/*.gd`, mainly `scripts/science_world.gd`, `scripts/cave_monster.gd`, `scripts/character_builder.gd`) | Project's own work; no third-party assets |
| Materials, glass/liquid transparency, HDR lighting, sky, particles (tank particles, steam, confetti) | Procedural in code (`StandardMaterial3D` / `ProceduralSkyMaterial` / `GPUParticles3D`) | Project's own work |
| Sound effects | Synthesized in code (`scripts/audio_synth.gd`, AudioStreamWAV) | Project's own work |
| Spoken Arabic instructions | Server-side Phonon TTS via `GET /api/tts?accent=ar-EG` (fetched at runtime, never bundled) | Server service; no audio files ship with the game |
| `fonts/Cairo.ttf` | Cairo typeface (Google Fonts) | SIL Open Font License 1.1 — full text in `fonts/OFL.txt`, kept beside the font as required |
| Godot Engine 4.7 | godotengine.org | MIT License (engine + export templates; not vendored in this repo) |

No CC0, CC-BY, stock, or marketplace models/textures/audio are used — zero
external assets. If external assets are ever added, record name, source URL,
licence and attribution here before committing them.
