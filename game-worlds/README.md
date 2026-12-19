# مختبر حي — game-worlds (Science World)

Godot 4.7 (GL Compatibility, web-first, thread support OFF) project for the
Rafiq «Living Lab» science world. A **separate project** from `game3d/` —
it lives in the same repository and reuses game3d's proven patterns
(`api_client.gd` Web fetch bridge + session cookie + demo mode,
`appearance_catalog.gd`, `character_builder.gd`, `player_controller.gd`,
`audio_synth.gd`, `settings_manager.gd`, Cairo font), copied into
`scripts/` with only the changes this world needs (SettingsManager no
longer depends on game3d's WorldBuilder).

## What is in the world

- `scenes/ScienceWorld.tscn` → `scripts/science_world.gd`: one procedural
  scene — warm-lit living lab (ACES + light glow, sky, clouds), benches,
  giant test tubes, storage tanks, Arabic signs.
- Player built by `character_builder` from the server family payload,
  walk/idle/celebrate animation, SpringArm3D follow camera with collision,
  sibling NPCs (`student_npc.gd`) that wander and wave, touch joystick +
  interact button, keyboard/mouse orbit, FPS counter + persisted
  Low/Medium/High quality with automatic step-down.
- Three **hands-on** experiment stations — the question only unlocks after
  the student actually performs the experiment:
  - **heat**: temperature slider drives tank particle speed + water colour
    + thermometer.
  - **states**: heat/cool buttons morph ice → water → steam visually.
  - **energy**: mix hot + cold cups and watch the thermometer settle at
    the equilibrium temperature.
- After the experiment: a touchable question panel **or** a simplified
  Star Blaster aim mode (`scripts/star_blaster_mini.gd` — target + shoot
  the answer). Grading is server-only.
- Mini mistake cave: a cute-scary procedural monster
  (`scripts/cave_monster.gd`) holds a science question from the student's
  own mistake notebook; a correct answer tames it (light colours + heart)
  and it follows the player. Returning restores server progress: mastery
  stars above completed stations and the tamed pet.
- Arabic spoken instructions via server Phonon TTS (`/api/tts`,
  `scripts/tts_player.gd`); SFX synthesized by `audio_synth.gd`.

## API (server contract: `src/lib/game-worlds.ts`)

`scripts/worlds_api.gd` (extends `ApiClient`):

- `GET /api/game-worlds/science`
- `POST /api/game-worlds/answer` `{stationId, questionId, choice}`
- `POST /api/game-worlds/cave-answer` `{questionId, choice}`

Demo mode (`?demo=1` / `--demo`) serves clearly-labelled local demo
science data and never claims XP, stars or pets.

## Build / export

Export preset `Web` mirrors game3d's (threads OFF,
`build/web/index.html`). Exporting/publishing is done by the coordinator;
this project is not published from here.

## Assets & licences

See [ASSETS.md](ASSETS.md). All art/sound is original and procedural;
the only bundled asset is the Cairo font (SIL OFL 1.1).
