extends Node3D
class_name ScienceWorld

## «مختبر حي» — the living science lab (game-worlds, Godot 4.7).
## One procedural scene: a warm, polished science lab with three hands-on
## experiment stations (heat / states / energy), a mini mistake cave with
## a tameable monster, sibling NPCs from the server family payload, touch +
## keyboard controls, a simplified Star Blaster answer mode, Phonon TTS
## instructions (/api/tts) and synthesized SFX. Grading, stars, XP and
## progress are server-only via WorldsApi; returning restores the exact
## server-reviewed progress (mastery stars + tamed pet included).

const QUALITY_LABELS: Array[String] = ["منخفضة", "متوسطة", "عالية"]
const WORLD_HALF_X := 19.0
const WORLD_HALF_Z := 13.0
const STATION_POS := {
	"heat": Vector3(-11.0, 0.0, -7.0),
	"states": Vector3(0.0, 0.0, -10.0),
	"energy": Vector3(11.0, 0.0, -7.0),
}
const CAVE_POS := Vector3(16.2, 0.0, 9.8)
const INTERACT_DIST := 3.6

var _font: Font
var _bold: Font
var _env: Environment
var _sun: DirectionalLight3D
var _clouds: Array[Node3D] = []

var _api: WorldsApi
var _audio: AudioSynth
var _tts: TtsPlayer
var _settings: SettingsManager
var _player: PlayerController
var _blaster: StarBlasterMini
var _demo_mode: bool = false
var _audio_unlocked: bool = false
var _started: bool = false

var _xp_total: int = 0
var _xp_today: int = 0

# Stations: id -> Dictionary of def data + live node refs + experiment state
var _stations: Dictionary = {}
var _station_order: Array[String] = ["heat", "states", "energy"]
var _confetti: Dictionary = {} # stationId -> GPUParticles3D

# Cave
var _cave_monster: CaveMonster = null
var _cave_mission: Dictionary = {} # {} = none
var _pet_monster: CaveMonster = null

# NPCs: Array of { npc, target: Vector3, wait: float, walking: bool }
var _npc_entries: Array[Dictionary] = []
var _rng := RandomNumberGenerator.new()

# Interaction / panels
var _near_id: String = ""
var _open_station: String = "" # station id or "cave" while a panel is open
var _panel_mode: String = "" # "experiment" | "question" | "feedback" | ""
var _experiment_done: bool = false
var _heat_start_value: float = 20.0
var _states_touched: bool = false
var _submitting: bool = false
var _feedback_correct: bool = false

# Aim (Star Blaster) mode
var _aim_active: bool = false
var _aim_for: String = "" # station id or "cave"
var _crosshair_pos: Vector2 = Vector2.ZERO

# HUD refs
var _ui: CanvasLayer
var _xp_label: Label
var _progress_label: Label
var _fps_label: Label
var _quality_btn: Button
var _mute_btn: Button
var _demo_label: Label
var _prompt_label: Label
var _interact_btn: Button
var _toast_label: Label
var _toast_time: float = 0.0
var _panel: PanelContainer
var _panel_box: VBoxContainer
var _crosshair: Control
var _fire_btn: Button
var _exit_aim_btn: Button
var _joy_base: Control
var _joy_knob: Control
var _joy_active: bool = false
var _joy_center: Vector2 = Vector2.ZERO
var _fps_accum: float = 0.0

# Live experiment visuals (updated in _process)
var _heat_temp: float = 20.0
var _heat_particles: Array[MeshInstance3D] = []
var _heat_water_mat: StandardMaterial3D
var _heat_thermo_fill: MeshInstance3D
var _heat_temp_label: Label3D
var _states_idx: int = 0 # 0 solid, 1 liquid, 2 gas
var _states_blend: float = 0.0 # 0 solid .. 2 gas, lerped
var _ice_mesh: MeshInstance3D
var _puddle_mesh: MeshInstance3D
var _steam_parts: Array[MeshInstance3D] = []
var _states_label: Label3D
var _energy_mixed: bool = false
var _energy_mix_t: float = 0.0
var _energy_temp: float = 20.0
var _energy_thermo_fill: MeshInstance3D
var _energy_temp_label: Label3D
var _energy_bowl_mat: StandardMaterial3D


func _ready() -> void:
	_rng.randomize()
	_load_fonts()
	_build_environment()

	_audio = AudioSynth.new()
	add_child(_audio)
	_api = WorldsApi.new()
	add_child(_api)
	_demo_mode = _api.demo_mode
	_tts = TtsPlayer.new()
	add_child(_tts)

	_build_lab()
	_build_cave()

	_blaster = StarBlasterMini.new()
	add_child(_blaster)
	_blaster.setup(_bold)
	_blaster.target_hit.connect(_on_blaster_target_hit)
	_blaster.projectile_missed.connect(func(_p: Vector3) -> void: _audio.play_poof())

	_player = PlayerController.new()
	_player.position = Vector3(0.0, 0.05, 9.0)
	add_child(_player)
	_player.set_facing_yaw(PI)
	_player.set_camera_zone("courtyard")
	_player.input_enabled = true
	_player.step_taken.connect(func() -> void: _audio.play_step())
	get_viewport().size_changed.connect(_on_viewport_size_changed)
	_player.update_camera_for_viewport(get_viewport().get_visible_rect().size)
	_player.snap_camera()
	_started = true

	_settings = SettingsManager.new()
	add_child(_settings)
	_settings.setup(_sun, null)
	_audio.set_muted(_settings.muted)
	_tts.set_muted(_settings.muted)
	_settings.auto_low_triggered.connect(func() -> void:
		_apply_env_quality()
		_show_toast("خفّضنا الجودة تلقائياً لأداء أسرع على جهازك"))

	_build_hud()
	_apply_env_quality()
	_fetch_world()


func _load_fonts() -> void:
	var base: Font = load("res://fonts/Cairo.ttf")
	var med := FontVariation.new()
	med.base_font = base
	med.variation_opentype = { 2003265652: 500 }
	_font = med
	var bold := FontVariation.new()
	bold.base_font = base
	bold.variation_opentype = { 2003265652: 800 }
	_bold = bold


func _on_viewport_size_changed() -> void:
	if _player:
		_player.update_camera_for_viewport(get_viewport().get_visible_rect().size)


# ------------------------------------------------------------------ helpers

func _mat(color: Color, roughness: float = 0.72, emission: float = 0.0, metallic: float = 0.0, rim: float = 0.0) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.roughness = roughness
	m.metallic = metallic
	if emission > 0.0:
		m.emission_enabled = true
		m.emission = color
		m.emission_energy_multiplier = emission
	if rim > 0.0:
		m.rim_enabled = true
		m.rim = rim
		m.rim_tint = 0.50
	return m


func _glass_mat(color: Color) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = Color(color.r, color.g, color.b, 0.32)
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	m.roughness = 0.12
	m.metallic = 0.1
	return m


func _box(parent: Node3D, pos: Vector3, size: Vector3, color: Color, rough: float = 0.72, emission: float = 0.0, metallic: float = 0.0) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var mesh := BoxMesh.new()
	mesh.size = size
	mesh.material = _mat(color, rough, emission, metallic)
	mi.mesh = mesh
	mi.position = pos
	parent.add_child(mi)
	return mi


func _sphere(parent: Node3D, pos: Vector3, radius: float, color: Color, scale_v: Vector3 = Vector3.ONE, rough: float = 0.70, emission: float = 0.0) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var mesh := SphereMesh.new()
	mesh.radius = radius
	mesh.height = radius * 2.0
	mesh.radial_segments = 16
	mesh.rings = 10
	mesh.material = _mat(color, rough, emission)
	mi.mesh = mesh
	mi.position = pos
	mi.scale = scale_v
	parent.add_child(mi)
	return mi


func _cylinder(parent: Node3D, pos: Vector3, radius: float, height: float, color: Color, rough: float = 0.70, metallic: float = 0.0) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var mesh := CylinderMesh.new()
	mesh.top_radius = radius
	mesh.bottom_radius = radius
	mesh.height = height
	mesh.radial_segments = 18
	mesh.material = _mat(color, rough, 0.0, metallic)
	mi.mesh = mesh
	mi.position = pos
	parent.add_child(mi)
	return mi


func _collider(pos: Vector3, size: Vector3) -> void:
	var body := StaticBody3D.new()
	body.collision_layer = 1
	body.collision_mask = 0
	var shape := CollisionShape3D.new()
	var box := BoxShape3D.new()
	box.size = size
	shape.shape = box
	shape.position = pos
	body.add_child(shape)
	add_child(body)


func _label3d(parent: Node3D, text: String, pos: Vector3, size_px: int, color: Color, pixel: float = 0.006) -> Label3D:
	var l := Label3D.new()
	l.text = text
	l.font = _bold
	l.font_size = size_px
	l.pixel_size = pixel
	l.modulate = color
	l.outline_size = 10
	l.outline_modulate = Color(0.04, 0.12, 0.11, 0.96)
	l.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	l.shaded = false
	l.text_direction = TextServer.DIRECTION_RTL
	l.language = "ar"
	l.position = pos
	parent.add_child(l)
	return l


func _make_star(parent: Node3D, pos: Vector3, r: float) -> Node3D:
	var root := Node3D.new()
	root.position = pos
	parent.add_child(root)
	var mat := _mat(Color(1.0, 0.84, 0.16), 0.2, 1.5)
	var core := _sphere(root, Vector3.ZERO, r * 0.55, Color(1.0, 0.84, 0.16))
	core.material_override = mat
	for rot_z in [0.0, 60.0, 120.0]:
		var ray := _box(root, Vector3.ZERO, Vector3(r * 1.7, r * 0.36, r * 0.36), Color(1.0, 0.84, 0.16))
		ray.material_override = mat
		ray.rotation_degrees.z = rot_z
	return root


# ------------------------------------------------------------------ environment

func _build_environment() -> void:
	var we := WorldEnvironment.new()
	_env = Environment.new()
	var sky := Sky.new()
	var sky_mat := ProceduralSkyMaterial.new()
	sky_mat.sky_top_color = Color(0.13, 0.38, 0.76)
	sky_mat.sky_horizon_color = Color(0.72, 0.82, 0.94)
	sky_mat.sky_curve = 0.16
	sky_mat.ground_bottom_color = Color(0.34, 0.29, 0.22)
	sky_mat.ground_horizon_color = Color(0.72, 0.64, 0.50)
	sky_mat.sun_angle_max = 16.0
	sky_mat.sun_curve = 0.08
	sky.sky_material = sky_mat
	_env.sky = sky
	_env.background_mode = Environment.BG_SKY
	_env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	_env.ambient_light_color = Color(0.82, 0.86, 0.94)
	_env.ambient_light_sky_contribution = 0.70
	_env.ambient_light_energy = 0.45
	_env.reflected_light_source = Environment.REFLECTION_SOURCE_SKY
	# Warm HDR-feel: ACES + selective glow (same tuning family as game3d)
	_env.tonemap_mode = Environment.TONE_MAPPER_ACES
	_env.tonemap_exposure = 0.82
	_env.tonemap_white = 5.5
	_env.adjustment_enabled = true
	_env.adjustment_brightness = 0.99
	_env.adjustment_contrast = 1.12
	_env.adjustment_saturation = 1.20
	_env.glow_enabled = true
	_env.glow_hdr_threshold = 1.18
	_env.glow_hdr_scale = 1.45
	_env.glow_intensity = 0.38
	_env.glow_strength = 0.82
	_env.glow_bloom = 0.05
	_env.glow_blend_mode = Environment.GLOW_BLEND_MODE_SOFTLIGHT
	_env.fog_enabled = true
	_env.fog_mode = Environment.FOG_MODE_EXPONENTIAL
	_env.fog_light_color = Color(0.72, 0.83, 0.93)
	_env.fog_sun_scatter = 0.18
	_env.fog_density = 0.0016
	_env.fog_aerial_perspective = 0.15
	we.environment = _env
	add_child(we)

	_sun = DirectionalLight3D.new()
	_sun.rotation_degrees = Vector3(-44.0, -32.0, 0.0)
	_sun.light_color = Color(1.0, 0.93, 0.80) # warm sunlight
	_sun.light_energy = 1.02
	_sun.shadow_enabled = true
	_sun.directional_shadow_max_distance = 80.0
	_sun.directional_shadow_mode = DirectionalLight3D.SHADOW_ORTHOGONAL
	_sun.shadow_blur = 1.65
	add_child(_sun)

	# Warm interior fill so the lab reads cosy, not clinical
	var fill := OmniLight3D.new()
	fill.position = Vector3(0.0, 5.2, -4.0)
	fill.light_color = Color(1.0, 0.88, 0.70)
	fill.light_energy = 0.55
	fill.omni_range = 26.0
	fill.shadow_enabled = false
	add_child(fill)

	# Drifting stylised clouds (no shadow cost)
	var cloud_mat := _mat(Color(1.0, 0.99, 0.97, 0.92), 1.0)
	cloud_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	cloud_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	for spec in [[-22.0, 17.0, -30.0, 3.4], [14.0, 19.0, -34.0, 4.2], [28.0, 16.0, -14.0, 2.8], [-28.0, 18.0, -8.0, 3.0]]:
		var cloud := Node3D.new()
		cloud.position = Vector3(float(spec[0]), float(spec[1]), float(spec[2]))
		add_child(cloud)
		for off in [Vector3.ZERO, Vector3(1.75, -0.22, 0.2), Vector3(-1.75, -0.28, -0.1), Vector3(0.65, 0.58, -0.18)]:
			var puff := _sphere(cloud, off * float(spec[3]) * 0.42, float(spec[3]) * 0.42, Color.WHITE, Vector3(1.28, 0.60, 0.92))
			puff.material_override = cloud_mat
			puff.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		_clouds.append(cloud)


func _apply_env_quality() -> void:
	if not _settings or not _env:
		return
	var q := _settings.quality
	var med_or_high := q > SettingsManager.Quality.LOW
	_env.glow_enabled = med_or_high
	_env.fog_enabled = med_or_high
	if _blaster:
		_blaster.particles_allowed = _settings.particles_enabled
	for sid in _confetti.keys():
		var p: GPUParticles3D = _confetti[sid]
		if is_instance_valid(p):
			p.visible = med_or_high
	if _quality_btn:
		_quality_btn.text = "الجودة: " + QUALITY_LABELS[q]


# ------------------------------------------------------------------ lab build

func _build_lab() -> void:
	var root := Node3D.new()
	root.name = "LivingLab"
	add_child(root)

	# Floor: warm lab tiles (base slab + alternating accent tiles + pads)
	_box(root, Vector3(0.0, -0.08, 0.0), Vector3(WORLD_HALF_X * 2.0 + 2.0, 0.16, WORLD_HALF_Z * 2.0 + 2.0), Color(0.87, 0.85, 0.78), 0.9)
	# Solid ground: the slab above is visual only — without this collider the
	# player falls through the world forever (found in native harness test).
	_collider(Vector3(0.0, -0.5, 0.0), Vector3(WORLD_HALF_X * 2.0 + 2.0, 1.0, WORLD_HALF_Z * 2.0 + 2.0))
	var tile_a := Color(0.90, 0.88, 0.81)
	var tile_b := Color(0.83, 0.84, 0.79)
	var tx := -18
	while tx < 19:
		var tz := -12
		while tz < 13:
			if (tx / 3 + tz / 3) % 2 == 0:
				_box(root, Vector3(float(tx) + 1.5, 0.006, float(tz) + 1.5), Vector3(2.96, 0.012, 2.96), tile_a if ((tx + tz) % 6 == 0) else tile_b, 0.92)
			tz += 3
		tx += 3
	# Central carpet path
	_box(root, Vector3(0.0, 0.012, 2.0), Vector3(3.4, 0.014, 20.0), Color(0.13, 0.48, 0.42), 0.95)

	# Perimeter: low warm walls + glass band at the back, fences elsewhere
	var wall_c := Color(0.94, 0.90, 0.82)
	_box(root, Vector3(0.0, 0.55, -WORLD_HALF_Z - 0.3), Vector3(WORLD_HALF_X * 2.0 + 1.2, 1.1, 0.6), wall_c, 0.85)
	var glass := MeshInstance3D.new()
	var glass_mesh := BoxMesh.new()
	glass_mesh.size = Vector3(WORLD_HALF_X * 2.0, 1.5, 0.08)
	glass.mesh = glass_mesh
	glass.material_override = _glass_mat(Color(0.62, 0.83, 0.92))
	glass.position = Vector3(0.0, 1.95, -WORLD_HALF_Z - 0.3)
	root.add_child(glass)
	_box(root, Vector3(0.0, 2.78, -WORLD_HALF_Z - 0.3), Vector3(WORLD_HALF_X * 2.0 + 1.2, 0.18, 0.6), Color(0.16, 0.45, 0.40), 0.7)
	for side in [-1.0, 1.0]:
		_box(root, Vector3(side * (WORLD_HALF_X + 0.3), 0.55, 0.0), Vector3(0.6, 1.1, WORLD_HALF_Z * 2.0 + 1.2), wall_c, 0.85)
	_box(root, Vector3(-10.0, 0.55, WORLD_HALF_Z + 0.3), Vector3(18.0, 1.1, 0.6), wall_c, 0.85)
	_box(root, Vector3(11.5, 0.55, WORLD_HALF_Z + 0.3), Vector3(15.0, 1.1, 0.6), wall_c, 0.85)
	_collider(Vector3(0.0, 1.0, -WORLD_HALF_Z - 0.3), Vector3(WORLD_HALF_X * 2.0 + 1.2, 3.0, 0.8))
	_collider(Vector3(-(WORLD_HALF_X + 0.3), 1.0, 0.0), Vector3(0.8, 3.0, WORLD_HALF_Z * 2.0 + 1.2))
	_collider(Vector3(WORLD_HALF_X + 0.3, 1.0, 0.0), Vector3(0.8, 3.0, WORLD_HALF_Z * 2.0 + 1.2))
	_collider(Vector3(-10.0, 1.0, WORLD_HALF_Z + 0.3), Vector3(18.4, 3.0, 0.8))
	_collider(Vector3(11.5, 1.0, WORLD_HALF_Z + 0.3), Vector3(15.4, 3.0, 0.8))

	# Entrance arch + main sign
	for side in [-1.0, 1.0]:
		_cylinder(root, Vector3(1.9 * side, 1.5, WORLD_HALF_Z + 0.3), 0.16, 3.0, Color(0.16, 0.45, 0.40), 0.5, 0.3)
	_box(root, Vector3(0.0, 3.15, WORLD_HALF_Z + 0.3), Vector3(4.6, 0.55, 0.35), Color(0.10, 0.42, 0.36), 0.55)
	_label3d(root, "مختبر حي", Vector3(0.0, 3.15, WORLD_HALF_Z - 0.05), 64, Color(1.0, 0.90, 0.45))
	_label3d(root, "عالم العلوم — جرّب، لاحظ، اكتشف!", Vector3(0.0, 4.6, -WORLD_HALF_Z + 1.2), 54, Color(1.0, 0.97, 0.88))

	# Side benches with flasks + giant test tubes along the back wall
	_build_bench(root, Vector3(-16.5, 0.0, -4.0), 0.0)
	_build_bench(root, Vector3(16.5, 0.0, -4.0), 0.0)
	_build_bench(root, Vector3(-16.5, 0.0, 3.0), 0.0)
	_build_giant_tubes(root)
	_build_storage_tanks(root)
	_build_plants(root)

	# The three experiment stations
	_build_station_heat(root)
	_build_station_states(root)
	_build_station_energy(root)


func _build_bench(parent: Node3D, pos: Vector3, _rot: float) -> void:
	var bench := Node3D.new()
	bench.position = pos
	parent.add_child(bench)
	_box(bench, Vector3(0.0, 0.78, 0.0), Vector3(1.1, 0.10, 4.4), Color(0.62, 0.45, 0.30), 0.6)
	for dz in [-1.9, 1.9]:
		for dx in [-0.4, 0.4]:
			_box(bench, Vector3(dx, 0.39, dz), Vector3(0.12, 0.78, 0.12), Color(0.35, 0.28, 0.22), 0.7)
	var flask_cols: Array[Color] = [Color(0.95, 0.45, 0.35), Color(0.30, 0.65, 0.95), Color(0.45, 0.85, 0.50), Color(0.95, 0.75, 0.25)]
	for i in range(4):
		var fz := -1.6 + float(i) * 1.05
		var col: Color = flask_cols[i]
		var flask := _sphere(bench, Vector3(0.0, 1.02, fz), 0.17, col, Vector3(1.0, 1.0, 1.0), 0.3, 0.35)
		flask.material_override = _glass_mat(col)
		_cylinder(bench, Vector3(0.0, 1.22, fz), 0.06, 0.22, col, 0.3)
	_collider(pos + Vector3(0.0, 0.6, 0.0), Vector3(1.3, 1.2, 4.6))


func _build_giant_tubes(parent: Node3D) -> void:
	var cols: Array[Color] = [Color(0.95, 0.42, 0.32), Color(0.25, 0.62, 0.95), Color(0.40, 0.85, 0.45), Color(0.98, 0.72, 0.20), Color(0.62, 0.42, 0.90)]
	for i in range(5):
		var x := -6.4 + float(i) * 3.2
		var z := -WORLD_HALF_Z + 1.15
		_box(parent, Vector3(x, 0.25, z), Vector3(1.5, 0.5, 0.8), Color(0.30, 0.34, 0.38), 0.5, 0.0, 0.4)
		var tube := MeshInstance3D.new()
		var tube_mesh := CylinderMesh.new()
		tube_mesh.top_radius = 0.42
		tube_mesh.bottom_radius = 0.42
		tube_mesh.height = 2.5
		tube_mesh.radial_segments = 18
		tube.mesh = tube_mesh
		tube.material_override = _glass_mat(Color(0.75, 0.88, 0.95))
		tube.position = Vector3(x, 1.75, z)
		parent.add_child(tube)
		var liquid_h := 0.9 + float(i % 3) * 0.45
		_cylinder(parent, Vector3(x, 0.5 + liquid_h * 0.5, z), 0.36, liquid_h, cols[i], 0.25)
		_sphere(parent, Vector3(x + 0.15, 0.65 + float(i % 2) * 0.3, z + 0.1), 0.07, Color.WHITE, Vector3.ONE, 0.2, 0.4)
		_collider(Vector3(x, 1.2, z), Vector3(1.2, 2.4, 0.9))


func _build_storage_tanks(parent: Node3D) -> void:
	for spec in [[-17.6, -11.2, Color(0.30, 0.62, 0.90)], [17.6, -11.2, Color(0.95, 0.55, 0.25)]]:
		var pos := Vector3(float(spec[0]), 0.0, float(spec[1]))
		var col: Color = spec[2]
		_cylinder(parent, pos + Vector3(0.0, 1.35, 0.0), 1.05, 2.7, col, 0.35, 0.45)
		_sphere(parent, pos + Vector3(0.0, 2.72, 0.0), 1.05, col, Vector3(1.0, 0.35, 1.0), 0.35)
		_cylinder(parent, pos + Vector3(0.0, 2.95, 0.0), 0.16, 0.4, Color(0.85, 0.87, 0.90), 0.3, 0.6)
		_box(parent, pos + Vector3(0.0, 1.5, 1.06), Vector3(0.5, 0.7, 0.06), Color(0.92, 0.96, 1.0), 0.2)
		_collider(pos + Vector3(0.0, 1.3, 0.0), Vector3(2.3, 2.6, 2.3))


func _build_plants(parent: Node3D) -> void:
	for pos in [Vector3(-17.8, 0.0, 7.5), Vector3(-6.0, 0.0, 11.8), Vector3(7.5, 0.0, 11.8), Vector3(-17.8, 0.0, -0.5)]:
		_cylinder(parent, pos + Vector3(0.0, 0.28, 0.0), 0.34, 0.56, Color(0.78, 0.42, 0.26), 0.8)
		_sphere(parent, pos + Vector3(0.0, 0.95, 0.0), 0.52, Color(0.25, 0.62, 0.35), Vector3(1.0, 0.85, 1.0), 0.9)
		_sphere(parent, pos + Vector3(0.25, 1.25, 0.1), 0.34, Color(0.32, 0.70, 0.40), Vector3.ONE, 0.9)


func _station_base(parent: Node3D, sid: String, accent: Color, title: String) -> Node3D:
	var pos: Vector3 = STATION_POS[sid]
	var root := Node3D.new()
	root.name = "Station_" + sid
	root.position = pos
	parent.add_child(root)
	# Coloured pad + bench + back board with the station title
	_box(root, Vector3(0.0, 0.02, 0.0), Vector3(5.4, 0.05, 4.4), accent.lightened(0.45), 0.9)
	_box(root, Vector3(0.0, 0.85, -1.15), Vector3(3.6, 0.12, 1.5), Color(0.96, 0.94, 0.90), 0.5)
	for dx in [-1.6, 1.6]:
		_box(root, Vector3(dx, 0.42, -1.15), Vector3(0.14, 0.84, 1.3), Color(0.38, 0.34, 0.30), 0.6)
	_box(root, Vector3(0.0, 2.55, -1.75), Vector3(4.3, 1.15, 0.18), accent, 0.55)
	_label3d(root, title, Vector3(0.0, 2.55, -1.60), 52, Color.WHITE)
	_collider(pos + Vector3(0.0, 0.6, -1.15), Vector3(3.8, 1.2, 1.7))
	# Mastery star (hidden until the server says the station is completed)
	var star := _make_star(root, Vector3(0.0, 3.65, -1.2), 0.42)
	star.visible = false
	# Celebration confetti (one-shot, quality-gated)
	var confetti := GPUParticles3D.new()
	confetti.amount = 42
	confetti.lifetime = 1.25
	confetti.one_shot = true
	confetti.explosiveness = 0.92
	confetti.emitting = false
	confetti.position = Vector3(0.0, 2.4, 0.2)
	var pm := ParticleProcessMaterial.new()
	pm.direction = Vector3(0.0, 1.0, 0.0)
	pm.spread = 42.0
	pm.initial_velocity_min = 3.2
	pm.initial_velocity_max = 5.4
	pm.gravity = Vector3(0.0, -6.5, 0.0)
	pm.scale_min = 0.05
	pm.scale_max = 0.10
	pm.color = Color(1.0, 0.84, 0.25)
	confetti.process_material = pm
	var quad := QuadMesh.new()
	quad.size = Vector2(0.12, 0.12)
	var quad_mat := StandardMaterial3D.new()
	quad_mat.albedo_color = Color(1.0, 0.84, 0.25)
	quad_mat.emission_enabled = true
	quad_mat.emission = Color(1.0, 0.76, 0.10)
	quad_mat.emission_energy_multiplier = 0.7
	quad_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	quad.material = quad_mat
	confetti.draw_pass_1 = quad
	root.add_child(confetti)
	_confetti[sid] = confetti
	var entry: Dictionary = _stations.get(sid, {})
	entry["root"] = root
	entry["star"] = star
	_stations[sid] = entry
	return root


func _thermometer(parent: Node3D, pos: Vector3) -> Dictionary:
	var holder := Node3D.new()
	holder.position = pos
	parent.add_child(holder)
	_box(holder, Vector3(0.0, 0.9, 0.0), Vector3(0.34, 1.9, 0.10), Color(0.97, 0.97, 0.95), 0.3)
	_sphere(holder, Vector3(0.0, 0.02, 0.0), 0.17, Color(0.92, 0.30, 0.24), Vector3.ONE, 0.3, 0.5)
	var fill := _box(holder, Vector3(0.0, 0.45, 0.03), Vector3(0.16, 0.9, 0.05), Color(0.92, 0.30, 0.24), 0.3, 0.6)
	fill.position.y = 0.45
	var label := _label3d(holder, "٢٠°", Vector3(0.0, 2.05, 0.1), 44, Color(0.15, 0.20, 0.25))
	return { "fill": fill, "label": label }


func _set_thermometer(parts: Dictionary, temp_c: float) -> void:
	var frac := clampf(temp_c / 100.0, 0.0, 1.0)
	var fill: MeshInstance3D = parts["fill"]
	var mesh := fill.mesh as BoxMesh
	mesh.size = Vector3(0.16, maxf(0.06, frac * 1.55), 0.05)
	fill.position.y = 0.12 + (frac * 1.55) * 0.5
	var label: Label3D = parts["label"]
	label.text = "%d°" % int(round(temp_c))


var _heat_thermo: Dictionary = {}
var _energy_thermo: Dictionary = {}


func _build_station_heat(parent: Node3D) -> void:
	var root := _station_base(parent, "heat", Color(0.90, 0.38, 0.22), "محطة الحرارة والجسيمات")
	# Glass water tank on the bench
	var tank := MeshInstance3D.new()
	var tank_mesh := CylinderMesh.new()
	tank_mesh.top_radius = 0.85
	tank_mesh.bottom_radius = 0.85
	tank_mesh.height = 1.35
	tank_mesh.radial_segments = 22
	tank.mesh = tank_mesh
	tank.material_override = _glass_mat(Color(0.70, 0.86, 0.95))
	tank.position = Vector3(-0.7, 1.60, -1.15)
	root.add_child(tank)
	_heat_water_mat = StandardMaterial3D.new()
	_heat_water_mat.albedo_color = Color(0.25, 0.55, 0.95, 0.85)
	_heat_water_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	_heat_water_mat.roughness = 0.15
	_heat_water_mat.emission_enabled = true
	_heat_water_mat.emission = Color(0.25, 0.55, 0.95)
	_heat_water_mat.emission_energy_multiplier = 0.25
	var water := MeshInstance3D.new()
	var water_mesh := CylinderMesh.new()
	water_mesh.top_radius = 0.76
	water_mesh.bottom_radius = 0.76
	water_mesh.height = 1.10
	water_mesh.radial_segments = 22
	water.mesh = water_mesh
	water.material_override = _heat_water_mat
	water.position = Vector3(-0.7, 1.52, -1.15)
	root.add_child(water)
	# Particle spheres inside the tank (speed follows the temperature)
	_heat_particles.clear()
	for i in range(22):
		var p := _sphere(root, Vector3(-0.7, 1.5, -1.15), 0.05, Color(1.0, 0.98, 0.90), Vector3.ONE, 0.25, 0.5)
		p.position = Vector3(-0.7 + _rng.randf_range(-0.55, 0.55), _rng.randf_range(1.05, 2.0), -1.15 + _rng.randf_range(-0.55, 0.55))
		_heat_particles.append(p)
	# Burner under the tank
	_cylinder(root, Vector3(-0.7, 0.94, -1.15), 0.30, 0.10, Color(0.25, 0.27, 0.32), 0.4, 0.5)
	_sphere(root, Vector3(-0.7, 1.02, -1.15), 0.16, Color(1.0, 0.55, 0.15), Vector3(1.0, 0.55, 1.0), 0.4, 1.6)
	_heat_thermo = _thermometer(root, Vector3(1.25, 0.92, -1.15))
	_heat_temp_label = _heat_thermo["label"]
	_set_thermometer(_heat_thermo, _heat_temp)


func _build_station_states(parent: Node3D) -> void:
	var root := _station_base(parent, "states", Color(0.25, 0.55, 0.90), "محطة حالات المادة")
	# Display dome on the bench
	var dome := MeshInstance3D.new()
	var dome_mesh := SphereMesh.new()
	dome_mesh.radius = 1.0
	dome_mesh.height = 2.0
	dome_mesh.radial_segments = 22
	dome_mesh.rings = 12
	dome.mesh = dome_mesh
	dome.material_override = _glass_mat(Color(0.75, 0.88, 0.96))
	dome.position = Vector3(0.0, 1.55, -1.15)
	dome.scale = Vector3(1.0, 0.78, 1.0)
	root.add_child(dome)
	_box(root, Vector3(0.0, 0.93, -1.15), Vector3(1.9, 0.08, 1.9), Color(0.30, 0.34, 0.40), 0.4, 0.0, 0.4)
	# Ice cube -> puddle -> steam particles (driven by _states_blend)
	var ice_mat := StandardMaterial3D.new()
	ice_mat.albedo_color = Color(0.72, 0.90, 1.0, 0.92)
	ice_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	ice_mat.roughness = 0.12
	ice_mat.emission_enabled = true
	ice_mat.emission = Color(0.55, 0.80, 1.0)
	ice_mat.emission_energy_multiplier = 0.35
	_ice_mesh = MeshInstance3D.new()
	var ice_mesh := BoxMesh.new()
	ice_mesh.size = Vector3(0.62, 0.62, 0.62)
	_ice_mesh.mesh = ice_mesh
	_ice_mesh.material_override = ice_mat
	_ice_mesh.position = Vector3(0.0, 1.30, -1.15)
	root.add_child(_ice_mesh)
	var puddle_mat := StandardMaterial3D.new()
	puddle_mat.albedo_color = Color(0.30, 0.62, 0.98, 0.85)
	puddle_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	puddle_mat.roughness = 0.1
	_puddle_mesh = MeshInstance3D.new()
	var puddle_mesh := CylinderMesh.new()
	puddle_mesh.top_radius = 0.55
	puddle_mesh.bottom_radius = 0.62
	puddle_mesh.height = 0.06
	puddle_mesh.radial_segments = 20
	_puddle_mesh.mesh = puddle_mesh
	_puddle_mesh.material_override = puddle_mat
	_puddle_mesh.position = Vector3(0.0, 1.0, -1.15)
	_puddle_mesh.scale = Vector3(0.2, 1.0, 0.2)
	root.add_child(_puddle_mesh)
	_steam_parts.clear()
	for i in range(10):
		var sp := _sphere(root, Vector3(0.0, 1.6, -1.15), 0.10, Color(0.96, 0.98, 1.0), Vector3.ONE, 0.6, 0.15)
		sp.material_override = _glass_mat(Color(0.96, 0.98, 1.0))
		sp.visible = false
		_steam_parts.append(sp)
	_states_label = _label3d(root, "الحالة: صلبة 🧊", Vector3(0.0, 0.45, 0.6), 44, Color(0.13, 0.30, 0.55))


func _build_station_energy(parent: Node3D) -> void:
	var root := _station_base(parent, "energy", Color(0.55, 0.36, 0.85), "محطة الطاقة الداخلية")
	# Hot cup (red) and cold cup (blue) feeding a mixing bowl
	for spec in [[-1.35, Color(0.92, 0.30, 0.24), "ساخن ٨٠°"], [1.35, Color(0.25, 0.55, 0.95), "بارد ٢٠°"]]:
		var x := float(spec[0])
		var col: Color = spec[1]
		_cylinder(root, Vector3(x, 1.15, -1.15), 0.34, 0.5, Color(0.96, 0.96, 0.94), 0.3)
		_cylinder(root, Vector3(x, 1.36, -1.15), 0.29, 0.06, col, 0.2)
		_label3d(root, str(spec[2]), Vector3(x, 0.45, 0.6), 40, col)
	# Mixing bowl in the middle
	_energy_bowl_mat = StandardMaterial3D.new()
	_energy_bowl_mat.albedo_color = Color(0.45, 0.65, 0.95)
	_energy_bowl_mat.roughness = 0.2
	var bowl := MeshInstance3D.new()
	var bowl_mesh := CylinderMesh.new()
	bowl_mesh.top_radius = 0.55
	bowl_mesh.bottom_radius = 0.34
	bowl_mesh.height = 0.42
	bowl_mesh.radial_segments = 20
	bowl.mesh = bowl_mesh
	bowl.material_override = _mat(Color(0.85, 0.87, 0.90), 0.3, 0.0, 0.5)
	bowl.position = Vector3(0.0, 1.12, -1.15)
	root.add_child(bowl)
	var mix_water := MeshInstance3D.new()
	var mix_mesh := CylinderMesh.new()
	mix_mesh.top_radius = 0.47
	mix_mesh.bottom_radius = 0.40
	mix_mesh.height = 0.16
	mix_mesh.radial_segments = 20
	mix_water.mesh = mix_mesh
	mix_water.material_override = _energy_bowl_mat
	mix_water.position = Vector3(0.0, 1.28, -1.15)
	root.add_child(mix_water)
	_energy_thermo = _thermometer(root, Vector3(2.15, 0.92, -1.15))
	_energy_temp_label = _energy_thermo["label"]
	_set_thermometer(_energy_thermo, _energy_temp)


# ------------------------------------------------------------------ cave

func _build_cave() -> void:
	var root := Node3D.new()
	root.name = "MistakeCave"
	root.position = CAVE_POS
	add_child(root)
	var rock := Color(0.23, 0.21, 0.28)
	var rock2 := Color(0.30, 0.27, 0.36)
	# Rocky arch: two pillars + top boulders, dark mouth disc behind
	for sx in [-1.0, 1.0]:
		_sphere(root, Vector3(1.35 * sx, 0.7, 0.0), 0.85, rock, Vector3(0.9, 1.15, 0.9), 0.95)
		_sphere(root, Vector3(1.15 * sx, 1.75, 0.0), 0.62, rock2, Vector3.ONE, 0.95)
	_sphere(root, Vector3(0.0, 2.35, 0.0), 0.95, rock, Vector3(1.55, 0.75, 0.95), 0.95)
	_sphere(root, Vector3(-0.8, 2.15, 0.15), 0.55, rock2, Vector3.ONE, 0.95)
	_sphere(root, Vector3(0.85, 2.2, -0.1), 0.5, rock, Vector3.ONE, 0.95)
	var mouth := _sphere(root, Vector3(0.0, 1.05, -0.55), 1.05, Color(0.05, 0.04, 0.09), Vector3(1.05, 1.05, 0.4), 1.0)
	mouth.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	# Glowing crystals at the entrance
	for spec in [[-1.9, Color(0.62, 0.42, 0.95)], [2.0, Color(0.35, 0.85, 0.90)], [-2.2, Color(0.95, 0.55, 0.75)]]:
		var cr := _sphere(root, Vector3(float(spec[0]), 0.32, 0.7), 0.22, spec[1], Vector3(0.6, 1.5, 0.6), 0.25, 1.3)
		cr.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_label3d(root, "كهف الأخطاء", Vector3(0.0, 3.35, 0.3), 50, Color(0.85, 0.78, 1.0))
	_label3d(root, "صلّح خطأك وروّض الوحش الصغير!", Vector3(0.0, 2.95, 0.3), 36, Color(0.92, 0.90, 0.98))
	_collider(CAVE_POS + Vector3(-1.6, 1.0, -0.3), Vector3(1.4, 2.2, 1.6))
	_collider(CAVE_POS + Vector3(1.6, 1.0, -0.3), Vector3(1.4, 2.2, 1.6))
	_collider(CAVE_POS + Vector3(0.0, 1.0, -1.15), Vector3(3.4, 2.2, 0.7))


func _spawn_cave_monster() -> void:
	if _cave_monster and is_instance_valid(_cave_monster):
		_cave_monster.queue_free()
	_cave_monster = CaveMonster.new()
	_cave_monster.position = CAVE_POS + Vector3(0.0, 0.0, 0.9)
	_cave_monster.rotation.y = PI # face the lab (+Z is behind it; PI faces player side)
	add_child(_cave_monster)
	_cave_monster.build(_bold, "؟")


func _spawn_pet() -> void:
	if _pet_monster and is_instance_valid(_pet_monster):
		return
	_pet_monster = CaveMonster.new()
	_pet_monster.position = _player.global_position + Vector3(1.4, 0.0, 1.0)
	add_child(_pet_monster)
	_pet_monster.build(_bold, "")
	_pet_monster.tame(_player)


# ------------------------------------------------------------------ NPCs

func _spawn_npcs(family: Dictionary) -> void:
	for entry in _npc_entries:
		var old: Node = entry["npc"]
		if is_instance_valid(old):
			old.queue_free()
	_npc_entries.clear()
	var siblings: Array = family.get("siblings", [])
	var spots: Array[Vector3] = [
		Vector3(-6.0, 0.0, 3.0), Vector3(6.5, 0.0, 4.5), Vector3(-4.0, 0.0, -3.5),
		Vector3(5.0, 0.0, -3.0), Vector3(0.0, 0.0, 5.5), Vector3(-9.0, 0.0, 6.0),
		Vector3(9.5, 0.0, 1.5), Vector3(2.5, 0.0, -6.5),
	]
	var count := mini(siblings.size(), spots.size())
	for i in range(count):
		var data: Dictionary = siblings[i]
		var npc := StudentNPC.new()
		npc.position = spots[i] + Vector3(0.0, 0.02, 0.0)
		npc.rotation.y = _rng.randf_range(0.0, TAU)
		add_child(npc)
		npc.build(data, _font)
		_npc_entries.append({
			"npc": npc,
			"target": spots[i],
			"wait": _rng.randf_range(1.0, 4.0),
			"walking": false,
		})


func _update_npcs(delta: float) -> void:
	if not _player:
		return
	var player_pos := _player.global_position
	for entry in _npc_entries:
		var npc: StudentNPC = entry["npc"]
		if not is_instance_valid(npc):
			continue
		if bool(entry["walking"]):
			var target: Vector3 = entry["target"]
			var to := target - npc.global_position
			to.y = 0.0
			var dist := to.length()
			if dist < 0.25:
				entry["walking"] = false
				entry["wait"] = _rng.randf_range(2.5, 6.0)
				npc.set_walking(false)
			else:
				var dir := to / dist
				npc.global_position += dir * 1.55 * delta
				npc.rotation.y = lerp_angle(npc.rotation.y, atan2(dir.x, dir.z), minf(1.0, delta * 7.0))
		else:
			entry["wait"] = float(entry["wait"]) - delta
			if float(entry["wait"]) <= 0.0:
				entry["target"] = Vector3(
					_rng.randf_range(-14.0, 14.0), 0.02,
					_rng.randf_range(-5.5, 10.5))
				entry["walking"] = true
				npc.set_walking(true)
		npc.update_npc(player_pos, delta)


# ------------------------------------------------------------------ HUD

func _style(bg: Color, radius: int = 16, border: Color = Color(0, 0, 0, 0), border_w: int = 0, pad_x: int = 14, pad_y: int = 8) -> StyleBoxFlat:
	var s := StyleBoxFlat.new()
	s.bg_color = bg
	s.corner_radius_top_left = radius
	s.corner_radius_top_right = radius
	s.corner_radius_bottom_left = radius
	s.corner_radius_bottom_right = radius
	if border_w > 0:
		s.border_color = border
		s.set_border_width_all(border_w)
	s.content_margin_left = pad_x
	s.content_margin_right = pad_x
	s.content_margin_top = pad_y
	s.content_margin_bottom = pad_y
	return s


func _hud_label(text: String, size_px: int, color: Color) -> Label:
	var l := Label.new()
	l.text = text
	l.add_theme_font_override("font", _bold)
	l.add_theme_font_size_override("font_size", size_px)
	l.add_theme_color_override("font_color", color)
	l.add_theme_color_override("font_shadow_color", Color(0.02, 0.08, 0.08, 0.55))
	l.add_theme_constant_override("shadow_offset_x", 1)
	l.add_theme_constant_override("shadow_offset_y", 2)
	return l


func _hud_button(text: String, bg: Color, fg: Color, size_px: int = 18, min_h: int = 44) -> Button:
	var b := Button.new()
	b.text = text
	b.add_theme_font_override("font", _bold)
	b.add_theme_font_size_override("font_size", size_px)
	b.add_theme_color_override("font_color", fg)
	b.add_theme_color_override("font_hover_color", fg)
	b.add_theme_color_override("font_pressed_color", fg)
	b.add_theme_stylebox_override("normal", _style(bg, 14))
	b.add_theme_stylebox_override("hover", _style(bg.lightened(0.10), 14))
	b.add_theme_stylebox_override("pressed", _style(bg.darkened(0.10), 14))
	b.add_theme_stylebox_override("disabled", _style(Color(bg, 0.45), 14))
	b.custom_minimum_size = Vector2(0.0, float(min_h))
	return b


func _build_hud() -> void:
	_ui = CanvasLayer.new()
	add_child(_ui)

	# Top bar
	var top := PanelContainer.new()
	top.set_anchors_preset(Control.PRESET_TOP_WIDE)
	top.offset_left = 10.0
	top.offset_right = -10.0
	top.offset_top = 8.0
	top.add_theme_stylebox_override("panel", _style(Color(0.06, 0.16, 0.15, 0.88), 18))
	_ui.add_child(top)
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 10)
	top.add_child(row)
	var title := _hud_label("🔬 مختبر حي — عالم العلوم", 20, Color(1.0, 0.97, 0.88))
	row.add_child(title)
	_xp_label = _hud_label("⭐ ٠", 18, Color(1.0, 0.87, 0.35))
	row.add_child(_xp_label)
	_progress_label = _hud_label("محطات: ٠/٣", 18, Color(0.85, 0.95, 0.90))
	row.add_child(_progress_label)
	_demo_label = _hud_label("وضع تجريبي — بدون XP", 15, Color(1.0, 0.75, 0.45))
	_demo_label.visible = _demo_mode
	row.add_child(_demo_label)
	var spacer := Control.new()
	spacer.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	row.add_child(spacer)
	_fps_label = _hud_label("FPS ٦٠", 15, Color(0.80, 0.88, 0.90))
	row.add_child(_fps_label)
	_quality_btn = _hud_button("الجودة: متوسطة", Color(0.16, 0.45, 0.40), Color.WHITE, 15, 38)
	_quality_btn.pressed.connect(_cycle_quality)
	row.add_child(_quality_btn)
	_mute_btn = _hud_button("🔊" if not _settings.muted else "🔇", Color(0.16, 0.45, 0.40), Color.WHITE, 16, 38)
	_mute_btn.pressed.connect(_toggle_mute)
	row.add_child(_mute_btn)

	# Interaction prompt + button
	_prompt_label = _hud_label("", 19, Color(1.0, 0.97, 0.88))
	_prompt_label.set_anchors_preset(Control.PRESET_CENTER_BOTTOM)
	_prompt_label.offset_left = -320.0
	_prompt_label.offset_right = 320.0
	_prompt_label.offset_top = -150.0
	_prompt_label.offset_bottom = -118.0
	_prompt_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_prompt_label.add_theme_stylebox_override("normal", _style(Color(0.05, 0.14, 0.13, 0.80), 14))
	_ui.add_child(_prompt_label)
	_interact_btn = _hud_button("🧪 افتح المحطة", Color(0.95, 0.62, 0.15), Color(0.20, 0.12, 0.02), 20, 58)
	_interact_btn.set_anchors_preset(Control.PRESET_BOTTOM_RIGHT)
	_interact_btn.offset_left = -250.0
	_interact_btn.offset_right = -24.0
	_interact_btn.offset_top = -190.0
	_interact_btn.offset_bottom = -132.0
	_interact_btn.visible = false
	_interact_btn.pressed.connect(_try_interact)
	_ui.add_child(_interact_btn)

	# Toast
	_toast_label = _hud_label("", 17, Color(1.0, 0.97, 0.88))
	_toast_label.set_anchors_preset(Control.PRESET_CENTER_TOP)
	_toast_label.offset_left = -340.0
	_toast_label.offset_right = 340.0
	_toast_label.offset_top = 64.0
	_toast_label.offset_bottom = 100.0
	_toast_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_toast_label.add_theme_stylebox_override("normal", _style(Color(0.10, 0.30, 0.27, 0.92), 14))
	_toast_label.visible = false
	_ui.add_child(_toast_label)

	_build_joystick()
	_build_panel()
	_build_aim_hud()
	_refresh_top_labels()


func _build_joystick() -> void:
	_joy_base = Control.new()
	_joy_base.set_anchors_preset(Control.PRESET_BOTTOM_LEFT)
	_joy_base.offset_left = 26.0
	_joy_base.offset_top = -196.0
	_joy_base.offset_right = 186.0
	_joy_base.offset_bottom = -36.0
	_joy_base.mouse_filter = Control.MOUSE_FILTER_STOP
	_ui.add_child(_joy_base)
	var base_panel := Panel.new()
	base_panel.set_anchors_preset(Control.PRESET_FULL_RECT)
	base_panel.add_theme_stylebox_override("panel", _style(Color(1, 1, 1, 0.16), 80, Color(1, 1, 1, 0.35), 2))
	base_panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_joy_base.add_child(base_panel)
	_joy_knob = Control.new()
	_joy_knob.custom_minimum_size = Vector2(64.0, 64.0)
	_joy_knob.size = Vector2(64.0, 64.0)
	_joy_knob.position = Vector2(48.0, 48.0)
	_joy_knob.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var knob_panel := Panel.new()
	knob_panel.set_anchors_preset(Control.PRESET_FULL_RECT)
	knob_panel.add_theme_stylebox_override("panel", _style(Color(1, 1, 1, 0.45), 32))
	knob_panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_joy_knob.add_child(knob_panel)
	_joy_base.add_child(_joy_knob)
	_joy_base.gui_input.connect(_on_joy_input)


func _on_joy_input(event: InputEvent) -> void:
	if event is InputEventMouseButton:
		var mb := event as InputEventMouseButton
		if mb.button_index == MOUSE_BUTTON_LEFT:
			_joy_active = mb.pressed
			if not mb.pressed:
				_reset_joy()
	elif event is InputEventScreenTouch:
		var st := event as InputEventScreenTouch
		_joy_active = st.pressed
		if not st.pressed:
			_reset_joy()
		else:
			_update_joy(st.position - _joy_base.global_position)
	elif event is InputEventMouseMotion and _joy_active:
		_update_joy((event as InputEventMouseMotion).position)
	elif event is InputEventScreenDrag:
		_update_joy((event as InputEventScreenDrag).position - _joy_base.global_position)


func _update_joy(local_pos: Vector2) -> void:
	var center := Vector2(80.0, 80.0)
	var delta := local_pos - center
	var max_r := 52.0
	if delta.length() > max_r:
		delta = delta.normalized() * max_r
	_joy_knob.position = center + delta - Vector2(32.0, 32.0)
	if _player:
		_player.virtual_move = Vector2(delta.x / max_r, delta.y / max_r)


func _reset_joy() -> void:
	_joy_active = false
	_joy_knob.position = Vector2(48.0, 48.0)
	if _player:
		_player.virtual_move = Vector2.ZERO


func _build_panel() -> void:
	_panel = PanelContainer.new()
	_panel.set_anchors_preset(Control.PRESET_CENTER)
	_panel.offset_left = -330.0
	_panel.offset_right = 330.0
	_panel.offset_top = -300.0
	_panel.offset_bottom = 300.0
	_panel.add_theme_stylebox_override("panel", _style(Color(0.97, 0.96, 0.92, 0.98), 22, Color(0.13, 0.48, 0.42), 3, 20, 16))
	_panel.visible = false
	_ui.add_child(_panel)
	var scroll := ScrollContainer.new()
	_panel.add_child(scroll)
	_panel_box = VBoxContainer.new()
	_panel_box.add_theme_constant_override("separation", 10)
	_panel_box.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	scroll.add_child(_panel_box)


func _build_aim_hud() -> void:
	_crosshair = Control.new()
	_crosshair.custom_minimum_size = Vector2(44.0, 44.0)
	_crosshair.size = Vector2(44.0, 44.0)
	_crosshair.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var h_bar := Panel.new()
	h_bar.position = Vector2(4.0, 20.0)
	h_bar.size = Vector2(36.0, 4.0)
	h_bar.add_theme_stylebox_override("panel", _style(Color(1.0, 0.85, 0.25, 0.95), 2))
	h_bar.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_crosshair.add_child(h_bar)
	var v_bar := Panel.new()
	v_bar.position = Vector2(20.0, 4.0)
	v_bar.size = Vector2(4.0, 36.0)
	v_bar.add_theme_stylebox_override("panel", _style(Color(1.0, 0.85, 0.25, 0.95), 2))
	v_bar.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_crosshair.add_child(v_bar)
	_crosshair.visible = false
	_ui.add_child(_crosshair)
	_fire_btn = _hud_button("⭐ أطلق", Color(0.95, 0.62, 0.15), Color(0.20, 0.12, 0.02), 21, 62)
	_fire_btn.set_anchors_preset(Control.PRESET_BOTTOM_RIGHT)
	_fire_btn.offset_left = -230.0
	_fire_btn.offset_right = -24.0
	_fire_btn.offset_top = -110.0
	_fire_btn.offset_bottom = -48.0
	_fire_btn.visible = false
	_fire_btn.pressed.connect(_fire_blaster)
	_ui.add_child(_fire_btn)
	_exit_aim_btn = _hud_button("✖ خروج", Color(0.45, 0.48, 0.52), Color.WHITE, 17, 48)
	_exit_aim_btn.set_anchors_preset(Control.PRESET_TOP_RIGHT)
	_exit_aim_btn.offset_left = -150.0
	_exit_aim_btn.offset_right = -14.0
	_exit_aim_btn.offset_top = 60.0
	_exit_aim_btn.offset_bottom = 108.0
	_exit_aim_btn.visible = false
	_exit_aim_btn.pressed.connect(func() -> void: _exit_blaster(false))
	_ui.add_child(_exit_aim_btn)


func _show_toast(text: String, duration: float = 3.6) -> void:
	if not _toast_label:
		return
	_toast_label.text = text
	_toast_label.visible = true
	_toast_time = duration


func _refresh_top_labels() -> void:
	if _xp_label:
		_xp_label.text = "⭐ XP %d" % _xp_total
	if _progress_label:
		var done := 0
		for sid in _station_order:
			var entry: Dictionary = _stations.get(sid, {})
			if str(entry.get("status", "")) == "completed":
				done += 1
		_progress_label.text = "محطات: %d/٣ ⭐" % done


func _cycle_quality() -> void:
	var next_q := (_settings.quality + 1) % 3
	_settings.set_quality(next_q, true)
	_apply_env_quality()
	_audio.play_click()
	_show_toast("الجودة الآن: " + QUALITY_LABELS[next_q])


func _toggle_mute() -> void:
	var m := not _settings.muted
	_settings.set_muted(m)
	_audio.set_muted(m)
	_tts.set_muted(m)
	_mute_btn.text = "🔇" if m else "🔊"


# ------------------------------------------------------------------ panels & flow

func _clear_panel() -> void:
	for child in _panel_box.get_children():
		_panel_box.remove_child(child)
		child.queue_free()


func _panel_title(text: String, color: Color = Color(0.08, 0.30, 0.27)) -> Label:
	var l := _hud_label(text, 24, color)
	l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	return l


func _panel_body(text: String) -> Label:
	var l := _hud_label(text, 17, Color(0.16, 0.20, 0.22))
	l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	return l


func _close_panel() -> void:
	_panel.visible = false
	_open_station = ""
	_panel_mode = ""
	_tts.stop()
	if _player:
		_player.input_enabled = true


func _open_station_panel(sid: String) -> void:
	var entry: Dictionary = _stations.get(sid, {})
	if entry.is_empty():
		return
	_open_station = sid
	_panel_mode = "experiment"
	_experiment_done = str(entry.get("status", "")) == "completed"
	_states_touched = false
	if sid == "heat":
		_heat_start_value = _heat_temp
	_clear_panel()
	_panel_box.add_child(_panel_title(str(entry.get("title", ""))))
	if _demo_mode:
		_panel_box.add_child(_panel_body("وضع تجريبي — سؤال تجريبي بدون XP."))
	var status := str(entry.get("status", ""))
	if status == "completed":
		_panel_box.add_child(_panel_body("✅ أنجزت المحطة دي قبل كده — نجمة الإتقان ⭐ فوقها (نجوم: %d). تقدر تعيد التجربة للمتعة!" % int(entry.get("stars", 0))))
	elif status == "locked":
		_panel_box.add_child(_panel_body("🔒 المحطة دي مقفولة دلوقتي — مفيش سؤال علوم متاح لها بعد."))
	_panel_box.add_child(_panel_body(str(entry.get("instruction", ""))))
	_build_experiment_controls(sid)
	var q_btn := _hud_button("❓ سؤال التجربة", Color(0.13, 0.55, 0.48), Color.WHITE, 19, 52)
	q_btn.disabled = not _experiment_done and status != "completed"
	q_btn.name = "QuestionButton"
	q_btn.pressed.connect(func() -> void: _open_question_view(sid))
	_panel_box.add_child(q_btn)
	if not _experiment_done and status != "completed":
		var hint := _panel_body("اعمل التجربة الأول (حرّك/بدّل بنفسك) وزر السؤال هيتفتح.")
		hint.name = "ExperimentHint"
		_panel_box.add_child(hint)
	var close_btn := _hud_button("إغلاق", Color(0.55, 0.58, 0.62), Color.WHITE, 17, 46)
	close_btn.pressed.connect(_close_panel)
	_panel_box.add_child(close_btn)
	_panel.visible = true
	if _player:
		_player.input_enabled = false
	_tts.speak(str(entry.get("instruction", "")))


func _refresh_question_button() -> void:
	var btn := _panel_box.get_node_or_null("QuestionButton") as Button
	if btn:
		btn.disabled = not _experiment_done
	var hint := _panel_box.get_node_or_null("ExperimentHint")
	if hint and _experiment_done:
		hint.queue_free()


func _build_experiment_controls(sid: String) -> void:
	match sid:
		"heat":
			var lab := _panel_body("🌡️ حرارة الماء: %d° — اسحب المؤشر وشاهد الجسيمات" % int(_heat_temp))
			lab.name = "HeatLabel"
			_panel_box.add_child(lab)
			var slider := HSlider.new()
			slider.min_value = 0.0
			slider.max_value = 100.0
			slider.step = 1.0
			slider.value = _heat_temp
			slider.custom_minimum_size = Vector2(0.0, 54.0)
			slider.value_changed.connect(func(v: float) -> void:
				_heat_temp = v
				var l2 := _panel_box.get_node_or_null("HeatLabel") as Label
				if l2:
					l2.text = "🌡️ حرارة الماء: %d° — اسحب المؤشر وشاهد الجسيمات" % int(v)
				if absf(v - _heat_start_value) >= 25.0 and not _experiment_done:
					_experiment_done = true
					_audio.play_splash()
					_refresh_question_button()
			)
			_panel_box.add_child(slider)
		"states":
			var lab := _panel_body("الحالة دلوقتي: %s — جرّب التسخين والتبريد" % _states_name())
			lab.name = "StatesLabel"
			_panel_box.add_child(lab)
			var row := HBoxContainer.new()
			row.add_theme_constant_override("separation", 10)
			var heat_btn := _hud_button("🔥 تسخين", Color(0.90, 0.42, 0.22), Color.WHITE, 18, 52)
			heat_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			heat_btn.pressed.connect(func() -> void: _change_state(1))
			row.add_child(heat_btn)
			var cool_btn := _hud_button("❄️ تبريد", Color(0.25, 0.55, 0.90), Color.WHITE, 18, 52)
			cool_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			cool_btn.pressed.connect(func() -> void: _change_state(-1))
			row.add_child(cool_btn)
			_panel_box.add_child(row)
		"energy":
			var lab := _panel_body("كوب ساخن ٨٠° + كوب بارد ٢٠° — اخلطهم وراقب الترمومتر وهو بيستقر")
			_panel_box.add_child(lab)
			var mix_btn := _hud_button("🥣 اخلط الكوبين", Color(0.55, 0.36, 0.85), Color.WHITE, 18, 52)
			mix_btn.pressed.connect(func() -> void:
				if not _energy_mixed:
					_energy_mixed = true
					_energy_mix_t = 0.0
					_audio.play_splash()
			)
			_panel_box.add_child(mix_btn)


func _states_name() -> String:
	match _states_idx:
		1:
			return "سائلة 💧"
		2:
			return "غازية (بخار) ☁️"
		_:
			return "صلبة 🧊"


func _change_state(dir: int) -> void:
	var next_idx := clampi(_states_idx + dir, 0, 2)
	if next_idx == _states_idx:
		return
	_states_idx = next_idx
	_states_touched = true
	if dir > 0:
		_audio.play_splash()
	else:
		_audio.play_click()
	var lab := _panel_box.get_node_or_null("StatesLabel") as Label
	if lab:
		lab.text = "الحالة دلوقتي: %s — جرّب التسخين والتبريد" % _states_name()
	if not _experiment_done:
		_experiment_done = true
		_refresh_question_button()


func _open_question_view(sid: String) -> void:
	var entry: Dictionary = _stations.get(sid, {})
	var qv: Variant = entry.get("question", null)
	if typeof(qv) != TYPE_DICTIONARY or (qv as Dictionary).is_empty():
		_show_toast("مفيش سؤال متاح للمحطة دي دلوقتي")
		return
	var question: Dictionary = qv
	_panel_mode = "question"
	_clear_panel()
	_panel_box.add_child(_panel_title("سؤال التجربة ❓"))
	_panel_box.add_child(_panel_body(str(question.get("prompt", ""))))
	var options: Array = question.get("options", [])
	for opt in options:
		var text := str(opt)
		var b := _hud_button(text, Color(0.16, 0.50, 0.72), Color.WHITE, 18, 52)
		b.pressed.connect(func() -> void: _submit_station_choice(sid, text))
		_panel_box.add_child(b)
	var blaster_btn := _hud_button("⭐ جرّب وضع بلاستر النجوم", Color(0.95, 0.62, 0.15), Color(0.20, 0.12, 0.02), 18, 52)
	blaster_btn.pressed.connect(func() -> void: _start_blaster(sid))
	_panel_box.add_child(blaster_btn)
	var back_btn := _hud_button("رجوع للتجربة", Color(0.55, 0.58, 0.62), Color.WHITE, 16, 44)
	back_btn.pressed.connect(func() -> void: _open_station_panel(sid))
	_panel_box.add_child(back_btn)
	_tts.speak(str(question.get("prompt", "")))


func _open_cave_panel() -> void:
	if _cave_mission.is_empty():
		_show_toast("الكهف هادي دلوقتي — مفيش أخطاء علوم مستنية الإصلاح 🎉")
		return
	_open_station = "cave"
	_panel_mode = "question"
	var cqv: Variant = _cave_mission.get("question", null)
	var question: Dictionary = cqv if typeof(cqv) == TYPE_DICTIONARY else {}
	_clear_panel()
	_panel_box.add_child(_panel_title("كهف الأخطاء 🦇", Color(0.30, 0.22, 0.50)))
	_panel_box.add_child(_panel_body("الوحش الصغير شايل سؤال من دفتر أخطائك (%s). حلّه صح وهيبقى صديقك الأليف ويمشي وراك!" % str(_cave_mission.get("subjectName", "العلوم"))))
	_panel_box.add_child(_panel_body(str(question.get("prompt", ""))))
	var options: Array = question.get("options", [])
	for opt in options:
		var text := str(opt)
		var b := _hud_button(text, Color(0.42, 0.32, 0.72), Color.WHITE, 18, 52)
		b.pressed.connect(func() -> void: _submit_cave_choice(text))
		_panel_box.add_child(b)
	var blaster_btn := _hud_button("⭐ جرّب وضع بلاستر النجوم", Color(0.95, 0.62, 0.15), Color(0.20, 0.12, 0.02), 18, 52)
	blaster_btn.pressed.connect(func() -> void: _start_blaster("cave"))
	_panel_box.add_child(blaster_btn)
	var close_btn := _hud_button("إغلاق", Color(0.55, 0.58, 0.62), Color.WHITE, 16, 44)
	close_btn.pressed.connect(_close_panel)
	_panel_box.add_child(close_btn)
	_panel.visible = true
	if _player:
		_player.input_enabled = false
	_tts.speak(str(question.get("prompt", "")))


func _show_feedback(correct: bool, body: Dictionary, back_station: String) -> void:
	_panel_mode = "feedback"
	_feedback_correct = correct
	_clear_panel()
	if correct:
		_panel_box.add_child(_panel_title("🎉 إجابة صحيحة!", Color(0.10, 0.55, 0.35)))
		_audio.play_correct()
	else:
		_panel_box.add_child(_panel_title("💧 مش المرة دي — الإجابة الصح: %s" % str(body.get("correctAnswer", "")), Color(0.75, 0.30, 0.20)))
		_audio.play_wrong()
	var expl := str(body.get("explanation", ""))
	if expl != "":
		_panel_box.add_child(_panel_body("💡 " + expl))
	if correct and int(body.get("xpEarned", 0)) > 0:
		_panel_box.add_child(_panel_body("كسبت %d XP ⭐" % int(body.get("xpEarned", 0))))
	if correct and back_station != "cave" and int(body.get("stars", 0)) > 0:
		_panel_box.add_child(_panel_body("نجوم المحطة: %s" % "⭐".repeat(int(body.get("stars", 0)))))
	if correct and back_station == "cave" and bool(body.get("petTamed", false)):
		_panel_box.add_child(_panel_body("💚 الوحش بقى أليف! هيتبعك في المختبر من دلوقتي."))
	var btn := _hud_button("تمام 👍" if correct else "حاول تاني", Color(0.13, 0.55, 0.48), Color.WHITE, 18, 52)
	btn.pressed.connect(func() -> void:
		if correct or back_station == "":
			_close_panel()
		elif back_station == "cave":
			_open_cave_panel()
		else:
			_open_question_view(back_station)
	)
	_panel_box.add_child(btn)
	_panel.visible = true
	_tts.speak(("أحسنت! " + expl) if correct else ("الإجابة الصحيحة: " + str(body.get("correctAnswer", "")) + ". " + expl))


# ------------------------------------------------------------------ answers

func _submit_station_choice(sid: String, choice: String) -> void:
	if _submitting:
		return
	var entry: Dictionary = _stations.get(sid, {})
	var qv: Variant = entry.get("question", null)
	var question: Dictionary = qv if typeof(qv) == TYPE_DICTIONARY else {}
	var qid := str(question.get("questionId", ""))
	if qid == "":
		return
	_submitting = true
	_api.submit_station_answer(sid, qid, choice, func(status: int, body: Dictionary) -> void:
		_submitting = false
		if status != 200:
			_show_toast(str(body.get("error", "حصلت مشكلة في الاتصال بالخادم")))
			return
		_xp_total = int(body.get("xpTotal", _xp_total))
		_xp_today = int(body.get("xpToday", _xp_today))
		var correct := bool(body.get("correct", false))
		if correct:
			entry["status"] = "completed"
			entry["stars"] = int(body.get("stars", entry.get("stars", 0)))
			entry["attempts"] = int(body.get("attempts", entry.get("attempts", 0)))
			_stations[sid] = entry
			_show_station_star(sid)
			_celebrate_station(sid)
		else:
			entry["attempts"] = int(body.get("attempts", int(entry.get("attempts", 0)) + 1))
			_stations[sid] = entry
			_audio.play_splash()
		_refresh_top_labels()
		_show_feedback(correct, body, sid)
	)


func _submit_cave_choice(choice: String) -> void:
	if _submitting:
		return
	var cqv: Variant = _cave_mission.get("question", null)
	var question: Dictionary = cqv if typeof(cqv) == TYPE_DICTIONARY else {}
	var qid := str(question.get("questionId", ""))
	if qid == "":
		return
	_submitting = true
	_api.submit_cave_answer(qid, choice, func(status: int, body: Dictionary) -> void:
		_submitting = false
		if status != 200:
			_show_toast(str(body.get("error", "حصلت مشكلة في الاتصال بالخادم")))
			return
		_xp_total = int(body.get("xpTotal", _xp_total))
		_xp_today = int(body.get("xpToday", _xp_today))
		var correct := bool(body.get("correct", false))
		if correct:
			_cave_mission = body.get("nextCaveMission", {}) if typeof(body.get("nextCaveMission", null)) == TYPE_DICTIONARY else {}
			if _cave_monster and is_instance_valid(_cave_monster):
				_cave_monster.tame(_player)
				_pet_monster = _cave_monster
				_cave_monster = null
			if not _cave_mission.is_empty():
				_spawn_cave_monster()
			_audio.play_celebration()
			if _player:
				_player.celebrate()
		_refresh_top_labels()
		_show_feedback(correct, body, "cave")
	)


func _show_station_star(sid: String) -> void:
	var entry: Dictionary = _stations.get(sid, {})
	var star: Node3D = entry.get("star", null)
	if star and is_instance_valid(star):
		star.visible = true


func _celebrate_station(sid: String) -> void:
	if _player:
		_player.celebrate()
	_audio.play_celebration()
	var confetti: GPUParticles3D = _confetti.get(sid, null)
	if confetti and is_instance_valid(confetti) and _settings.particles_enabled:
		confetti.restart()


# ------------------------------------------------------------------ blaster mode

func _start_blaster(for_id: String) -> void:
	var question: Dictionary = {}
	var anchor_pos := Vector3.ZERO
	if for_id == "cave":
		var cq: Variant = _cave_mission.get("question", null)
		question = cq if typeof(cq) == TYPE_DICTIONARY else {}
		anchor_pos = CAVE_POS + Vector3(0.0, 0.0, 0.9)
	else:
		var entry: Dictionary = _stations.get(for_id, {})
		var sq: Variant = entry.get("question", null)
		question = sq if typeof(sq) == TYPE_DICTIONARY else {}
		anchor_pos = STATION_POS[for_id]
	var options: Array = question.get("options", [])
	if options.is_empty():
		return
	_aim_for = for_id
	_panel.visible = false
	_tts.stop()
	var stand := anchor_pos + Vector3(0.0, 0.05, 3.4)
	var target_center := anchor_pos + Vector3(0.0, 2.05, -0.4)
	var anchor := {
		"student_stand": stand,
		"target_center": target_center,
		"center_x": stand.x,
		"side_sign": 1.0,
		"cam_z": stand.z + 2.6,
		"cam_y": 2.15,
		"cam_z_portrait": stand.z + 3.1,
		"cam_y_portrait": 2.35,
	}
	_player.enter_aim_mode(anchor)
	_player.input_enabled = false
	_blaster.spawn_targets(target_center, options)
	_aim_active = true
	_crosshair_pos = get_viewport().get_visible_rect().size * 0.5
	_crosshair.visible = true
	_fire_btn.visible = true
	_exit_aim_btn.visible = true
	_audio.play_click()
	_show_toast("وجّه التصويب ⭐ نحو الإجابة الصح واضغط «أطلق»")


func _exit_blaster(submitted: bool) -> void:
	if not _aim_active:
		return
	_aim_active = false
	_blaster.clear_all()
	_crosshair.visible = false
	_fire_btn.visible = false
	_exit_aim_btn.visible = false
	_player.exit_aim_mode()
	_player.input_enabled = false # panel reopens below
	if not submitted:
		if _aim_for == "cave":
			_open_cave_panel()
		elif _aim_for != "":
			_open_question_view(_aim_for)
	_aim_for = ""


func _fire_blaster() -> void:
	if not _aim_active:
		return
	var cam := _player.get_camera()
	_audio.play_zap()
	_player.trigger_blaster_recoil()
	_blaster.fire(_player.get_blaster_muzzle_world_pos(), cam, _crosshair_pos)


func _on_blaster_target_hit(_idx: int, option_text: String) -> void:
	if not _aim_active:
		return
	_audio.play_star_hit()
	var for_id := _aim_for
	_exit_blaster(true)
	if for_id == "cave":
		_panel.visible = true
		_submit_cave_choice(option_text)
	else:
		_panel.visible = true
		_submit_station_choice(for_id, option_text)


# ------------------------------------------------------------------ interaction

func _find_near_target() -> String:
	if not _player:
		return ""
	var p := _player.global_position
	var best := ""
	var best_dist := INTERACT_DIST
	for sid in _station_order:
		var d := Vector2(p.x - STATION_POS[sid].x, p.z - STATION_POS[sid].z).length()
		if d < best_dist:
			best_dist = d
			best = sid
	var dc := Vector2(p.x - CAVE_POS.x, p.z - (CAVE_POS.z + 0.9)).length()
	if dc < best_dist:
		best = "cave"
	return best


func _try_interact() -> void:
	if _panel.visible or _aim_active:
		return
	match _near_id:
		"cave":
			_audio.play_click()
			_open_cave_panel()
		"heat", "states", "energy":
			_audio.play_click()
			_open_station_panel(_near_id)


# ------------------------------------------------------------------ API wiring

func _fetch_world() -> void:
	_api.fetch_science(func(status: int, body: Dictionary) -> void:
		if status != 200:
			_show_toast(str(body.get("error", "تعذّر تحميل عالم العلوم — سجّل الدخول الأول")), 6.0)
			return
		_apply_world(body)
	)


func _apply_world(body: Dictionary) -> void:
	_xp_total = int(body.get("xpTotal", 0))
	_xp_today = int(body.get("xpToday", 0))
	var family: Variant = body.get("family", null)
	if typeof(family) == TYPE_DICTIONARY:
		var fam: Dictionary = family
		var player_data: Variant = fam.get("player", null)
		if typeof(player_data) == TYPE_DICTIONARY:
			_player.apply_student(player_data, _font)
			_player.set_facing_yaw(PI)
		_spawn_npcs(fam)
	var stations_arr: Array = body.get("stations", [])
	for item in stations_arr:
		if typeof(item) != TYPE_DICTIONARY:
			continue
		var def: Dictionary = item
		var sid := str(def.get("id", ""))
		if not _stations.has(sid):
			continue
		var entry: Dictionary = _stations[sid]
		for key in ["kind", "title", "instruction", "status", "attempts", "stars", "completedAt", "question"]:
			entry[key] = def.get(key, entry.get(key, null))
		_stations[sid] = entry
		if str(entry.get("status", "")) == "completed":
			_show_station_star(sid)
	var cave: Variant = body.get("caveMission", null)
	_cave_mission = cave if typeof(cave) == TYPE_DICTIONARY else {}
	var pets: Array = body.get("pets", [])
	if not _cave_mission.is_empty():
		_spawn_cave_monster()
	if not pets.is_empty():
		# A previously tamed pet follows the player again on return.
		if _cave_mission.is_empty():
			_spawn_cave_monster()
			if _cave_monster:
				_pet_monster = _cave_monster
				_cave_monster = null
				_pet_monster.tame(_player)
		else:
			_spawn_pet()
	_refresh_top_labels()
	var student_v: Variant = body.get("student", null)
	var student_name := "بطل"
	if typeof(student_v) == TYPE_DICTIONARY:
		student_name = str((student_v as Dictionary).get("name", "بطل"))
	_show_toast("أهلاً بك في المختبر الحي يا %s 🔬" % student_name, 4.5)


# ------------------------------------------------------------------ input & loop

func _unhandled_input(event: InputEvent) -> void:
	if not _audio_unlocked and (event is InputEventMouseButton or event is InputEventKey):
		_audio_unlocked = true
		_audio.unlock()
	if _aim_active:
		if event is InputEventMouseMotion:
			_crosshair_pos = (event as InputEventMouseMotion).position
		elif event is InputEventScreenDrag:
			_crosshair_pos = (event as InputEventScreenDrag).position
		elif event is InputEventMouseButton:
			var mb := event as InputEventMouseButton
			if mb.pressed and mb.button_index == MOUSE_BUTTON_LEFT:
				_crosshair_pos = mb.position
				_fire_blaster()
		elif event is InputEventKey:
			var k := event as InputEventKey
			if k.pressed and k.keycode == KEY_ESCAPE:
				_exit_blaster(false)
		return
	if event.is_action_pressed("interact"):
		if _panel.visible:
			_close_panel()
		else:
			_try_interact()


func _process(delta: float) -> void:
	# Clouds drift
	for cloud in _clouds:
		cloud.position.x += delta * 0.35
		if cloud.position.x > 46.0:
			cloud.position.x = -46.0
	# Toast timer
	if _toast_time > 0.0:
		_toast_time -= delta
		if _toast_time <= 0.0 and _toast_label:
			_toast_label.visible = false
	# FPS counter
	_fps_accum += delta
	if _fps_accum >= 0.25:
		_fps_accum = 0.0
		if _fps_label:
			_fps_label.text = "FPS %d" % Engine.get_frames_per_second()
	# NPCs wander/wave
	_update_npcs(delta)
	# Mastery stars slowly spin
	for sid in _station_order:
		var entry: Dictionary = _stations.get(sid, {})
		var star: Node3D = entry.get("star", null)
		if star and is_instance_valid(star) and star.visible:
			star.rotation.y += delta * 1.4
	# Experiment visuals
	_update_heat_visuals(delta)
	_update_states_visuals(delta)
	_update_energy_visuals(delta)
	# Proximity prompt
	if not _panel.visible and not _aim_active:
		_near_id = _find_near_target()
		_interact_btn.visible = _near_id != ""
		if _near_id == "cave":
			_interact_btn.text = "🦇 ادخل كهف الأخطاء"
			_prompt_label.text = "كهف الأخطاء — الوحش الصغير مستنيك!"
		elif _near_id != "":
			var entry2: Dictionary = _stations.get(_near_id, {})
			_interact_btn.text = "🧪 افتح المحطة"
			_prompt_label.text = str(entry2.get("title", ""))
		else:
			_prompt_label.text = ""
		_prompt_label.visible = _near_id != ""
	else:
		_interact_btn.visible = false
		_prompt_label.visible = false
	# Aim loop
	if _aim_active:
		var cam := _player.get_camera()
		if cam:
			var vp_size := get_viewport().get_visible_rect().size
			if not (get_viewport().gui_get_focus_owner() is Button):
				var mouse := get_viewport().get_mouse_position()
				if mouse != Vector2.ZERO:
					_crosshair_pos = mouse
			_crosshair_pos.x = clampf(_crosshair_pos.x, 24.0, vp_size.x - 24.0)
			_crosshair_pos.y = clampf(_crosshair_pos.y, 70.0, vp_size.y - 24.0)
			_crosshair.position = _crosshair_pos - Vector2(22.0, 22.0)
			_blaster.update_hover(cam, _crosshair_pos)
			_player.set_aim_world_point(_blaster.aim_world_point(cam, _crosshair_pos))


func _update_heat_visuals(delta: float) -> void:
	if _heat_particles.is_empty():
		return
	var speed := lerpf(0.25, 3.2, _heat_temp / 100.0)
	var t := Time.get_ticks_msec() / 1000.0
	for i in range(_heat_particles.size()):
		var p := _heat_particles[i]
		var seed := float(i) * 1.73
		p.position.x = -0.7 + sin(t * speed + seed) * 0.5 * (0.4 + 0.6 * fmod(seed, 1.0))
		p.position.y = 1.52 + sin(t * speed * 1.4 + seed * 2.1) * 0.38
		p.position.z = -1.15 + cos(t * speed * 0.8 + seed) * 0.5
	if _heat_water_mat:
		var hot := Color(0.95, 0.35, 0.20)
		var cold := Color(0.25, 0.55, 0.95)
		var c := cold.lerp(hot, _heat_temp / 100.0)
		_heat_water_mat.albedo_color = Color(c.r, c.g, c.b, 0.85)
		_heat_water_mat.emission = c
	if not _heat_thermo.is_empty():
		_set_thermometer(_heat_thermo, _heat_temp)


func _update_states_visuals(delta: float) -> void:
	_states_blend = lerpf(_states_blend, float(_states_idx), minf(1.0, delta * 2.6))
	var b := _states_blend
	if _ice_mesh:
		var ice_scale := clampf(1.0 - b, 0.0, 1.0)
		_ice_mesh.scale = Vector3.ONE * maxf(ice_scale, 0.001)
		_ice_mesh.visible = ice_scale > 0.02
		_ice_mesh.position.y = 0.99 + 0.31 * ice_scale
	if _puddle_mesh:
		var puddle_scale := clampf(1.0 - absf(b - 1.0), 0.0, 1.0)
		_puddle_mesh.scale = Vector3(maxf(puddle_scale, 0.05), 1.0, maxf(puddle_scale, 0.05))
		_puddle_mesh.visible = puddle_scale > 0.03
	var steam_on := b > 1.45
	var t := Time.get_ticks_msec() / 1000.0
	for i in range(_steam_parts.size()):
		var sp := _steam_parts[i]
		sp.visible = steam_on and _settings.particles_enabled
		if sp.visible:
			var ph := fmod(t * 0.55 + float(i) * 0.37, 1.0)
			sp.position = Vector3(sin(float(i) * 2.4 + t) * 0.22, 1.25 + ph * 0.85, -1.15 + cos(float(i) * 1.9) * 0.18)
			sp.scale = Vector3.ONE * (0.5 + ph * 1.1)
	if _states_label:
		_states_label.text = "الحالة: %s" % _states_name()


func _update_energy_visuals(delta: float) -> void:
	if _energy_mixed and _energy_mix_t < 1.0:
		_energy_mix_t = minf(1.0, _energy_mix_t + delta / 2.5)
		# Hot 80 + cold 20 in equal cups settle at 50 degrees
		_energy_temp = lerpf(20.0, 50.0, _energy_mix_t)
		if _energy_mix_t >= 1.0 and _open_station == "energy" and not _experiment_done:
			_experiment_done = true
			_refresh_question_button()
	if _energy_bowl_mat:
		var frac := clampf((_energy_temp - 20.0) / 60.0, 0.0, 1.0)
		_energy_bowl_mat.albedo_color = Color(0.30, 0.62, 0.98).lerp(Color(0.85, 0.45, 0.55), frac)
	if not _energy_thermo.is_empty():
		_set_thermometer(_energy_thermo, _energy_temp)
