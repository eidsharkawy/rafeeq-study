extends Node3D
class_name GoldenSlice

## «الشريحة الذهبية» — HDR procedural Rafiq 3D school:
## - Sunlit Mediterranean courtyard (patterned MultiMesh pavers, tiered animated fountain,
##   waving school flagpole, benches, glowing lampposts, bunting, flowers, grass, trees,
##   and «حديقة أشجاري» persistent grove)
## - Full school wing/corridor with ONE distinctly colored swinging door per student subject
##   (all visible subjects, no cap) and FULL walkable themed classrooms behind every door
##   (lazy-built with shared meshes/materials and distance culling)
## - HDR-feel GL Compatibility graphics: ACES tonemapping, adjusted contrast/saturation,
##   quality-gated Bloom/Glow & atmospheric fog, gradient ProceduralSky, soft shadows,
##   auto FPS step-down (<25 FPS for 4s -> Low), visible FPS counter & quality switcher
## - Animated student (walk/run/idle/celebrate) wearing their own saved
##   appearance, real sibling students in the courtyard (phase 2, capped),
##   2 courtyard teachers + 1 Teacher NPC per classroom, in-game character
##   editor (phase 3)
## - Mistake-notebook mission using 3D Star Blaster aiming (StarBlasterAim) + 2D touch-choice
##   alternative; server-only grading/XP/tree persistence; demo mode clearly labelled with
##   zero XP/tree claims. Zero external assets (procedural only + bundled Cairo OFL font).

const TEAL := Color(0.06, 0.39, 0.34)
const TEAL_DARK := Color(0.035, 0.24, 0.22)
const GOLD := Color(0.95, 0.70, 0.05)
const CREAM := Color(0.89, 0.80, 0.64)
const SAND := Color(0.75, 0.62, 0.44)
const TERRA := Color(0.79, 0.36, 0.22)
const GRASS := Color(0.19, 0.51, 0.23)
const GRASS_DARK := Color(0.12, 0.37, 0.17)
const WOOD := Color(0.56, 0.37, 0.20)
const INK := Color(0.09, 0.12, 0.14)
const WATER := Color(0.14, 0.68, 0.82)

const QUALITY_LABELS := ["منخفضة", "متوسطة", "عالية"]
const FIRE_COOLDOWN_SEC := 0.35
const KEYBOARD_AIM_SPEED := 540.0

var _font: Font
var _bold: Font
var _api: ApiClient
var _audio: AudioSynth
var _settings: SettingsManager
var _player: PlayerController
var _wing: GoldenClassroomBuilder
var _aim: StarBlasterAim
var _sun: DirectionalLight3D
var _env: Environment
var _grove: Node3D
var _tree_nodes: Dictionary = {}
var _confetti: CPUParticles3D
var _fountain_particles: CPUParticles3D
var _flag_cloth: MeshInstance3D
var _clouds: Array[Node3D] = []
var _lamp_halos: Array[Node3D] = []

# Courtyard NPCs: { node, home, patrol_to, speed, phase, roaming }
var _courtyard_npcs: Array[Dictionary] = []
# Real sibling students (phase 2), same entry shape; capped for performance
var _student_npcs: Array[Dictionary] = []
var _family: Dictionary = {}
const MAX_SIBLING_NPCS := 8
var _guide_teacher: TeacherNPC

# Session & gameplay state
var _started: bool = false
var _loaded: bool = false
var _login_required: bool = false
var _demo_mode: bool = false
var _student_name: String = ""
var _xp_total: int = 0
var _subjects: Array = []
var _trees: Array = []
var _mission: Dictionary = {}
var _current_classroom_idx: int = -1
var _current_classroom_subject_id: String = ""
var _current_classroom_subject_name: String = ""
var _in_wing: bool = false
var _last_interact_key: String = ""
var _last_result: String = "none"
var _last_toast_text: String = ""

# Active question session (strictly separated: "mission" vs "classroom")
var _active_mode: String = "" # "" | "mission" | "classroom"
var _active_question: Dictionary = {}
var _active_subject_id: String = ""
var _active_subject_name: String = ""
var _active_room_idx: int = -1
var _active_pending_points: int = 0
var _last_tree_created: bool = false
var _fetching_question: bool = false

# Star Blaster Aim & 2D touch-choice fallback state
var _aim_active: bool = false
var _aim_locked: bool = false
var _graded_for_question: bool = false
var _submitting: bool = false
var _panel_open: bool = false
var _fire_cooldown: float = 0.0
var _active_aim_anchor: Dictionary = {}
var _crosshair_pos: Vector2 = Vector2(640.0, 360.0)
var _crosshair_locked: bool = false
var _crosshair_fire_pulse: float = 0.0
var _tab_target_idx: int = -1
var _last_tap_target_idx: int = -1
var _last_tap_time_ms: int = 0
var _pending_feedback: Dictionary = {}
var _feedback_delay_timer: float = 0.0

# Timers (avoid per-frame string/HUD churn)
var _time: float = 0.0
var _fps_timer: float = 0.0
var _qa_timer: float = 0.0
var _toast_time: float = 0.0

# HUD controls
var _hud_main_root: Control
var _top_bar: PanelContainer
var _objective_label: Label
var _status_label: Label
var _demo_badge: PanelContainer
var _demo_badge_label: Label
var _fps_label: Label
var _old_btn: Button
var _exit_btn: Button
var _quality_btn: Button
var _mute_btn: Button
var _courtyard_btn: Button
var _interact_btn: Button
var _run_btn: Button
var _start_overlay: PanelContainer
var _start_title: Label
var _start_body: Label
var _start_hint: Label
var _start_btn: Button
var _start_old_btn: Button
var _mission_panel: PanelContainer
var _mission_title: Label
var _mission_prompt: Label
var _options_box: VBoxContainer
var _feedback_label: Label
var _mission_back_aim_btn: Button
var _mission_next_btn: Button
var _mission_close_btn: Button
var _toast_panel: PanelContainer
var _toast_label: Label
var _joy_base: Panel
var _joy_knob: Panel
var _joy_touch_id: int = -1
var _joy_origin: Vector2 = Vector2.ZERO
var _cam_touch_id: int = -1

# Aim HUD controls
var _aim_layer: Control
var _aim_playfield: Control
var _aim_crosshair_ctrl: Control
var _aim_title_label: Label
var _aim_prompt_label: Label
var _aim_fire_btn: Button
var _aim_touch_btn: Button
var _aim_close_btn: Button
var _aim_feedback_panel: PanelContainer
var _aim_feedback_title: Label
var _aim_feedback_body: Label
var _aim_feedback_next_btn: Button
var _aim_feedback_action_btn: Button

# Character editor (phase 3)
var _look_btn: Button
var _editor_panel: PanelContainer
var _editor_status: Label
var _editor_option_btns: Dictionary = {} # "field:id" -> Button
var _editor_open: bool = false
var _editor_save_seq: int = 0
var _editor_saved_pos: Vector3 = Vector3.ZERO
var _editor_saved_yaw: float = 0.0
var _editor_saved_orbit_yaw: float = 0.0
var _editor_saved_orbit_pitch: float = -0.22


func _ready() -> void:
	_load_fonts()
	_build_environment()
	_build_courtyard()
	_build_grove()

	_audio = AudioSynth.new()
	add_child(_audio)
	_api = ApiClient.new()
	add_child(_api)
	_demo_mode = _api.demo_mode

	_wing = GoldenClassroomBuilder.new()
	add_child(_wing)
	_wing.setup(_font, _bold)
	_wing.door_opened_sfx.connect(func() -> void:
		if _started:
			_audio.play_door())
	# Build initial scenic wing using default demo subjects until API responds
	_wing.build_wing(ApiClient.DEMO_SUBJECTS)

	_aim = StarBlasterAim.new()
	add_child(_aim)
	_aim.setup(_bold)
	_aim.hovered_target_changed.connect(_on_aim_hovered_changed)
	_aim.projectile_arrived_target.connect(_on_aim_projectile_arrived)
	_aim.projectile_missed.connect(_on_aim_projectile_missed)

	_build_courtyard_npcs()

	_player = PlayerController.new()
	_player.position = Vector3(0.0, 0.05, 10.5)
	_player.orbit_yaw = 0.0
	_player.orbit_pitch = -0.22
	add_child(_player)
	_player.set_facing_yaw(PI)
	_player.set_camera_zone("courtyard")
	_player.input_enabled = false
	_player.step_taken.connect(func() -> void: _audio.play_step())
	get_viewport().size_changed.connect(_on_viewport_size_changed)
	_player.update_camera_for_viewport(get_viewport().get_visible_rect().size)
	_player.snap_camera()

	_settings = SettingsManager.new()
	add_child(_settings)
	_settings.setup(_sun, null)
	_audio.set_muted(_settings.muted)
	_settings.auto_low_triggered.connect(func() -> void:
		_apply_env_quality()
		_show_toast("خفّضنا الجودة تلقائياً لأداء أسرع على جهازك"))

	_build_confetti()
	_build_hud()
	_update_responsive_hud()
	_apply_env_quality()
	_fetch_golden()
	_publish_qa_state()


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
	var sz := get_viewport().get_visible_rect().size
	_player.update_camera_for_viewport(sz)
	_update_responsive_hud()
	if _aim_active and not _active_aim_anchor.is_empty():
		_player.update_aim_camera_for_anchor(_active_aim_anchor)
		_crosshair_pos = _clamp_crosshair(_crosshair_pos)


# ------------------------------------------------------------------ HDR environment & courtyard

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
	mesh.radial_segments = 16
	mesh.material = _mat(color, rough, 0.0, metallic)
	mi.mesh = mesh
	mi.position = pos
	parent.add_child(mi)
	return mi


func _collider(pos: Vector3, size: Vector3) -> void:
	var body := StaticBody3D.new()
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


func _build_environment() -> void:
	var we := WorldEnvironment.new()
	_env = Environment.new()
	var sky := Sky.new()
	var sky_mat := ProceduralSkyMaterial.new()
	sky_mat.sky_top_color = Color(0.11, 0.37, 0.78)
	sky_mat.sky_horizon_color = Color(0.58, 0.79, 0.96)
	sky_mat.sky_curve = 0.16
	sky_mat.ground_bottom_color = Color(0.32, 0.28, 0.22)
	sky_mat.ground_horizon_color = Color(0.68, 0.61, 0.49)
	sky_mat.sun_angle_max = 16.0
	sky_mat.sun_curve = 0.08
	sky.sky_material = sky_mat
	_env.sky = sky
	_env.background_mode = Environment.BG_SKY
	_env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	_env.ambient_light_color = Color(0.76, 0.85, 0.96)
	_env.ambient_light_sky_contribution = 0.72
	_env.ambient_light_energy = 0.42
	_env.reflected_light_source = Environment.REFLECTION_SOURCE_SKY

	# Balanced HDR-feel ACES tonemapping: rich colors, zero washed-out whites
	_env.tonemap_mode = Environment.TONE_MAPPER_ACES
	_env.tonemap_exposure = 0.80
	_env.tonemap_white = 5.5
	_env.adjustment_enabled = true
	_env.adjustment_brightness = 0.98
	_env.adjustment_contrast = 1.13
	_env.adjustment_saturation = 1.20

	# Selective Bloom/Glow (threshold > 1.15 so only emissive HDR elements bloom, never sunlit walls)
	_env.glow_enabled = true
	_env.glow_hdr_threshold = 1.18
	_env.glow_hdr_scale = 1.45
	_env.glow_intensity = 0.38
	_env.glow_strength = 0.82
	_env.glow_bloom = 0.05
	_env.glow_blend_mode = Environment.GLOW_BLEND_MODE_SOFTLIGHT

	# Subtle atmospheric depth fog (Medium/High only)
	_env.fog_enabled = true
	_env.fog_mode = Environment.FOG_MODE_EXPONENTIAL
	_env.fog_light_color = Color(0.68, 0.82, 0.94)
	_env.fog_sun_scatter = 0.18
	_env.fog_density = 0.0020
	_env.fog_aerial_perspective = 0.18

	we.environment = _env
	add_child(we)

	_sun = DirectionalLight3D.new()
	_sun.rotation_degrees = Vector3(-42.0, -34.0, 0.0)
	_sun.light_color = Color(1.0, 0.92, 0.78)
	_sun.light_energy = 1.00
	_sun.shadow_enabled = true
	_sun.directional_shadow_max_distance = 76.0
	_sun.directional_shadow_mode = DirectionalLight3D.SHADOW_ORTHOGONAL
	_sun.shadow_blur = 1.65
	add_child(_sun)

	# Stylized sunlit clouds drifting slowly across the sky (no shadow cost)
	var cloud_mat := _mat(Color(1.0, 0.99, 0.97, 0.92), 1.0)
	cloud_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	cloud_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	for spec in [[-20.0, 16.0, -32.0, 3.4], [12.0, 18.0, -36.0, 4.2], [26.0, 15.0, -16.0, 2.8], [-28.0, 17.0, -10.0, 3.0], [2.0, 19.0, -44.0, 3.8]]:
		var cloud := Node3D.new()
		cloud.position = Vector3(float(spec[0]), float(spec[1]), float(spec[2]))
		add_child(cloud)
		for off in [Vector3.ZERO, Vector3(1.75, -0.22, 0.2), Vector3(-1.75, -0.28, -0.1), Vector3(0.65, 0.58, -0.18)]:
			var puff := _sphere(cloud, off * float(spec[3]) * 0.42, float(spec[3]) * 0.42, Color.WHITE, Vector3(1.28, 0.60, 0.92))
			puff.material_override = cloud_mat
			puff.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		_clouds.append(cloud)


func _apply_env_quality() -> void:
	if not _settings:
		return
	var q := _settings.quality
	if _env:
		var high := q == SettingsManager.Quality.HIGH
		var med_or_high := q > SettingsManager.Quality.LOW
		_env.glow_enabled = med_or_high
		_env.glow_intensity = 0.48 if high else 0.36
		_env.glow_strength = 0.86 if high else 0.80
		_env.glow_bloom = 0.09 if high else 0.05
		_env.fog_enabled = med_or_high
	if _wing:
		_wing.apply_quality(q)
	if _aim:
		_aim.set_particles_allowed(_settings.particles_enabled)
	if _fountain_particles:
		_fountain_particles.emitting = q > SettingsManager.Quality.LOW
	for h in _lamp_halos:
		if is_instance_valid(h):
			h.visible = q > SettingsManager.Quality.LOW
	if _quality_btn:
		_quality_btn.text = "الجودة: " + QUALITY_LABELS[q]


func _build_courtyard() -> void:
	var root := Node3D.new()
	root.name = "GoldenCourtyard"
	add_child(root)

	# Courtyard base slab + MultiMesh patterned warm limestone tiles (1 draw call)
	var base := _box(root, Vector3(0.0, -0.06, 5.4), Vector3(31.2, 0.12, 22.8), SAND, 0.88)
	base.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_build_courtyard_tiles(root)

	# Ceremonial teal-and-gold promenade to the grand entrance
	var walk := _box(root, Vector3(0.0, 0.025, 5.2), Vector3(3.8, 0.05, 19.6), Color(0.06, 0.35, 0.31), 0.78)
	walk.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var gold_strip := _box(root, Vector3(0.0, 0.045, 5.2), Vector3(0.28, 0.025, 19.4), GOLD, 0.42, 0.30, 0.35)
	gold_strip.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF

	# Lush left (grove) & right (garden/fountain) grass wings with subtle tonal grass bands + stone curbs
	_box(root, Vector3(-11.6, 0.02, 5.4), Vector3(7.4, 0.08, 21.8), GRASS, 0.94)
	_box(root, Vector3(11.6, 0.02, 5.4), Vector3(7.4, 0.08, 21.8), GRASS, 0.94)
	for gz in [-1.5, 4.5, 10.5]:
		var strip_l := _box(root, Vector3(-11.6, 0.046, gz), Vector3(7.2, 0.03, 2.8), GRASS_DARK.lightened(0.06), 0.95)
		strip_l.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		var strip_r := _box(root, Vector3(11.6, 0.046, gz), Vector3(7.2, 0.03, 2.8), GRASS_DARK.lightened(0.06), 0.95)
		strip_r.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_box(root, Vector3(0.0, 0.02, 15.6), Vector3(31.2, 0.08, 2.4), GRASS_DARK, 0.95)
	for curb_x in [-7.85, 7.85]:
		_box(root, Vector3(curb_x, 0.10, 5.4), Vector3(0.28, 0.20, 21.4), SAND.darkened(0.14), 0.82)

	# Stone stepping-stone path leading into «حديقة أشجاري»
	for si in range(5):
		var st := _cylinder(root, Vector3(-3.0 - float(si) * 1.45, 0.055, 2.2), 0.50, 0.05, CREAM, 0.84)
		st.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF

	# Courtyard ground & outer perimeter colliders (starts at Z=-5.4 so school wing behind Z=-5.6 is open!)
	_collider(Vector3(0.0, -0.30, 5.4), Vector3(34.0, 0.60, 24.0))
	_collider(Vector3(-15.3, 1.5, 5.6), Vector3(0.6, 3.0, 22.0))
	_collider(Vector3(15.3, 1.5, 5.6), Vector3(0.6, 3.0, 22.0))
	_collider(Vector3(0.0, 1.5, 16.8), Vector3(31.6, 3.0, 0.6))

	# Low decorative fence + sculpted hedges along the south border
	for x in range(-14, 15, 2):
		_box(root, Vector3(float(x), 0.48, 16.2), Vector3(0.16, 0.96, 0.16), TEAL_DARK, 0.55, 0.0, 0.25)
		_sphere(root, Vector3(float(x), 1.00, 16.2), 0.11, GOLD, Vector3.ONE, 0.35, 0.15)
	_box(root, Vector3(0.0, 0.86, 16.2), Vector3(29.2, 0.12, 0.10), TEAL, 0.55)
	for i in range(10):
		_sphere(root, Vector3(-13.5 + float(i) * 3.0, 0.56, 15.45), 0.86, GRASS_DARK, Vector3(1.25, 0.72, 0.90), 0.94)

	# MultiMesh flowers & grass tufts
	_build_flowers(root)
	_build_grass_tufts(root)

	# Sculpted Tiered Courtyard Fountain (right-center plaza)
	_build_fountain(root, Vector3(5.6, 0.0, 4.4))

	# Tall Rafiq School Flagpole with animated waving flag (left-center plaza)
	_build_flagpole(root, Vector3(-5.5, 0.0, 10.6))

	# Wooden & wrought-iron courtyard benches
	for bx in [-5.6, 5.6]:
		var bench := Node3D.new()
		bench.position = Vector3(bx, 0.0, 8.6 if bx > 0.0 else 6.6)
		bench.rotation.y = PI if bx < 0.0 else 0.0
		root.add_child(bench)
		_box(bench, Vector3(0.0, 0.48, 0.0), Vector3(2.25, 0.12, 0.56), WOOD, 0.62)
		_box(bench, Vector3(0.0, 0.92, -0.28), Vector3(2.25, 0.50, 0.10), WOOD.lightened(0.08), 0.62)
		for lx in [-0.90, 0.90]:
			_box(bench, Vector3(lx, 0.24, 0.0), Vector3(0.12, 0.48, 0.50), TEAL_DARK, 0.48, 0.0, 0.30)
		_collider(bench.position + Vector3(0.0, 0.5, 0.0), Vector3(2.35, 1.0, 0.72))

	# Glowing HDR lampposts with soft bloom halos
	var halo_mat := StandardMaterial3D.new()
	halo_mat.albedo_color = Color(1.0, 0.90, 0.54, 0.22)
	halo_mat.emission_enabled = true
	halo_mat.emission = Color(1.0, 0.86, 0.42)
	halo_mat.emission_energy_multiplier = 1.4
	halo_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	halo_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	halo_mat.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED

	for lp in [Vector3(-4.6, 0.0, 1.0), Vector3(4.6, 0.0, 1.0), Vector3(-4.2, 0.0, 12.2), Vector3(4.2, 0.0, 12.2)]:
		_cylinder(root, lp + Vector3(0.0, 1.55, 0.0), 0.075, 3.1, TEAL_DARK, 0.42, 0.35)
		_cylinder(root, lp + Vector3(0.0, 0.15, 0.0), 0.22, 0.30, TEAL, 0.55)
		var bulb := _sphere(root, lp + Vector3(0.0, 3.22, 0.0), 0.22, Color(1.0, 0.90, 0.54), Vector3.ONE, 0.22, 2.2)
		bulb.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		var halo := _sphere(root, lp + Vector3(0.0, 3.22, 0.0), 0.50, Color.WHITE)
		halo.material_override = halo_mat
		halo.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		_lamp_halos.append(halo)

	# Festive colorful bunting flags strung overhead
	var flag_colors := [TERRA, GOLD, TEAL, Color(0.28, 0.54, 0.94), Color(0.92, 0.42, 0.62)]
	for i in range(15):
		var t := float(i) / 14.0
		var x := lerpf(-9.8, 9.8, t)
		var y := 5.8 - sin(t * PI) * 0.62
		var flag := _box(root, Vector3(x, y, 2.0), Vector3(0.44, 0.54, 0.04), flag_colors[i % flag_colors.size()], 0.72)
		flag.rotation.z = sin(t * PI * 2.0) * 0.10
		flag.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF

	# Lush stylized courtyard trees on right & back corners
	for tp in [Vector3(11.8, 0.0, -1.2), Vector3(12.6, 0.0, 7.6), Vector3(11.4, 0.0, 13.0), Vector3(-13.2, 0.0, 13.0)]:
		_make_tree(root, tp, 1.18, GRASS_DARK, false)


func _build_courtyard_tiles(root: Node3D) -> void:
	var mm := MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	mm.use_colors = true
	var mesh := BoxMesh.new()
	mesh.size = Vector3(1.88, 0.026, 1.88)
	var mat := StandardMaterial3D.new()
	mat.vertex_color_use_as_albedo = true
	mat.roughness = 0.86
	mesh.material = mat
	mm.mesh = mesh

	var spots: Array[Vector3] = []
	for ix in range(-7, 8):
		for iz in range(-2, 8):
			if absf(float(ix) * 2.0) < 2.2:
				continue
			if (ix + iz) % 2 == 0:
				spots.append(Vector3(float(ix) * 2.0, 0.014, float(iz) * 2.0 + 0.6))
	mm.instance_count = spots.size()
	for i in range(spots.size()):
		mm.set_instance_transform(i, Transform3D(Basis.IDENTITY, spots[i]))
		var tint := SAND.darkened(0.08) if i % 4 == 0 else (SAND.lightened(0.06) if i % 3 == 0 else SAND.lerp(TERRA, 0.12))
		mm.set_instance_color(i, tint)
	var mmi := MultiMeshInstance3D.new()
	mmi.multimesh = mm
	mmi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(mmi)


func _build_fountain(parent: Node3D, pos: Vector3) -> void:
	var f := Node3D.new()
	f.position = pos
	parent.add_child(f)
	var stone := CREAM.darkened(0.06)
	# Octagonal basin rim & stone base
	_cylinder(f, Vector3(0.0, 0.28, 0.0), 1.62, 0.56, stone, 0.72)
	_cylinder(f, Vector3(0.0, 0.58, 0.0), 1.70, 0.12, CREAM, 0.65)
	# Glowing shimmering turquoise water surface
	var water_disc := _cylinder(f, Vector3(0.0, 0.54, 0.0), 1.46, 0.08, WATER, 0.14)
	water_disc.material_override = _mat(WATER, 0.12, 0.65, 0.15)
	water_disc.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	# Double sculpted tiers + golden spout
	_cylinder(f, Vector3(0.0, 0.92, 0.0), 0.32, 0.95, stone, 0.68)
	_cylinder(f, Vector3(0.0, 1.32, 0.0), 0.84, 0.14, CREAM, 0.62)
	var mid_water := _cylinder(f, Vector3(0.0, 1.38, 0.0), 0.72, 0.05, WATER, 0.12)
	mid_water.material_override = _mat(WATER, 0.12, 0.70, 0.15)
	mid_water.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_cylinder(f, Vector3(0.0, 1.65, 0.0), 0.18, 0.58, stone, 0.65)
	_sphere(f, Vector3(0.0, 2.00, 0.0), 0.16, GOLD, Vector3.ONE, 0.28, 0.45)

	# Sparkling animated water-drop fountain particles (quality-gated)
	_fountain_particles = CPUParticles3D.new()
	_fountain_particles.position = Vector3(0.0, 2.10, 0.0)
	_fountain_particles.amount = 36
	_fountain_particles.lifetime = 0.95
	_fountain_particles.direction = Vector3(0.0, 1.0, 0.0)
	_fountain_particles.spread = 36.0
	_fountain_particles.initial_velocity_min = 1.6
	_fountain_particles.initial_velocity_max = 2.5
	_fountain_particles.gravity = Vector3(0.0, -5.8, 0.0)
	var drop := SphereMesh.new()
	drop.radius = 0.055
	drop.height = 0.11
	drop.radial_segments = 6
	drop.rings = 4
	drop.material = _mat(Color(0.75, 0.96, 1.0), 0.10, 1.15)
	_fountain_particles.mesh = drop
	f.add_child(_fountain_particles)

	_collider(pos + Vector3(0.0, 0.75, 0.0), Vector3(3.2, 1.5, 3.2))


func _build_flagpole(parent: Node3D, pos: Vector3) -> void:
	var fp := Node3D.new()
	fp.position = pos
	parent.add_child(fp)
	_cylinder(fp, Vector3(0.0, 0.25, 0.0), 0.62, 0.50, CREAM.darkened(0.06), 0.78)
	_cylinder(fp, Vector3(0.0, 0.54, 0.0), 0.42, 0.12, TEAL, 0.60)
	_cylinder(fp, Vector3(0.0, 3.70, 0.0), 0.065, 6.4, Color(0.86, 0.88, 0.90), 0.28, 0.65)
	_sphere(fp, Vector3(0.0, 7.00, 0.0), 0.16, GOLD, Vector3.ONE, 0.25, 0.55)
	# Animated Rafiq banner (teal with gold emblem strip)
	_flag_cloth = _box(fp, Vector3(0.95, 6.22, 0.0), Vector3(1.82, 1.06, 0.05), TEAL, 0.62)
	_flag_cloth.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var stripe := _box(_flag_cloth, Vector3(0.0, 0.0, 0.0), Vector3(1.84, 0.22, 0.06), GOLD, 0.40, 0.35)
	stripe.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_collider(pos + Vector3(0.0, 1.0, 0.0), Vector3(1.1, 2.0, 1.1))


func _build_flowers(root: Node3D) -> void:
	var mm := MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	mm.use_colors = true
	var mesh := SphereMesh.new()
	mesh.radius = 0.115
	mesh.height = 0.23
	mesh.radial_segments = 8
	mesh.rings = 6
	var mat := StandardMaterial3D.new()
	mat.vertex_color_use_as_albedo = true
	mat.roughness = 0.62
	mesh.material = mat
	mm.mesh = mesh
	var rng := RandomNumberGenerator.new()
	rng.seed = 20261217
	var spots: Array[Vector3] = []
	for i in range(140):
		var side := -1.0 if i % 2 == 0 else 1.0
		spots.append(Vector3(side * rng.randf_range(8.5, 14.3), 0.22, rng.randf_range(-4.2, 14.2)))
	mm.instance_count = spots.size()
	var colors := [Color(0.96, 0.42, 0.54), GOLD, Color(0.99, 0.97, 0.90), Color(0.64, 0.48, 0.96), TERRA]
	for i in range(spots.size()):
		var b := Basis().scaled(Vector3.ONE * rng.randf_range(0.8, 1.38))
		mm.set_instance_transform(i, Transform3D(b, spots[i]))
		mm.set_instance_color(i, colors[i % colors.size()])
	var mmi := MultiMeshInstance3D.new()
	mmi.multimesh = mm
	mmi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(mmi)


func _build_grass_tufts(root: Node3D) -> void:
	var mm := MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	mm.use_colors = true
	var mesh := CylinderMesh.new()
	mesh.top_radius = 0.0
	mesh.bottom_radius = 0.16
	mesh.height = 0.42
	mesh.radial_segments = 6
	var mat := StandardMaterial3D.new()
	mat.vertex_color_use_as_albedo = true
	mat.roughness = 0.94
	mesh.material = mat
	mm.mesh = mesh
	var rng := RandomNumberGenerator.new()
	rng.seed = 9917
	mm.instance_count = 170
	for i in range(170):
		var side := -1.0 if i % 2 == 0 else 1.0
		var pos := Vector3(side * rng.randf_range(8.3, 14.4), 0.24, rng.randf_range(-4.5, 14.5))
		var b := Basis(Vector3.UP, rng.randf() * TAU).scaled(Vector3.ONE * rng.randf_range(0.8, 1.48))
		mm.set_instance_transform(i, Transform3D(b, pos))
		mm.set_instance_color(i, GRASS.lerp(GRASS_DARK, rng.randf()))
	var mmi := MultiMeshInstance3D.new()
	mmi.multimesh = mm
	mmi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(mmi)


# ------------------------------------------------------------------ «حديقة أشجاري» grove

func _build_grove() -> void:
	_grove = Node3D.new()
	_grove.name = "MyTreesGrove"
	add_child(_grove)
	_box(_grove, Vector3(-11.4, 0.14, -3.2), Vector3(5.8, 0.24, 0.95), WOOD, 0.62)
	_label3d(_grove, "حديقة أشجاري", Vector3(-11.4, 1.05, -3.2), 60, Color(1.0, 0.96, 0.78), 0.0066)
	for px in [-13.9, -8.9]:
		_cylinder(_grove, Vector3(px, 0.55, -3.2), 0.09, 1.1, WOOD.darkened(0.14), 0.65)
		var orb := _sphere(_grove, Vector3(px, 1.18, -3.2), 0.13, GOLD, Vector3.ONE, 0.25, 1.4)
		orb.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF


func _tree_slot(index: int) -> Vector3:
	var col := index % 3
	var row := index / 3
	return Vector3(-13.4 + float(col) * 2.0, 0.0, -0.5 + float(row) * 2.2)


func _make_tree(parent: Node3D, pos: Vector3, s: float, leaf: Color, with_fruit: bool = true) -> Node3D:
	var tree := Node3D.new()
	tree.position = pos
	parent.add_child(tree)
	_cylinder(tree, Vector3(0.0, 0.78 * s, 0.0), 0.17 * s, 1.56 * s, WOOD.darkened(0.10), 0.80)
	_cylinder(tree, Vector3(0.0, 0.10, 0.0), 0.56 * s, 0.20, Color(0.46, 0.34, 0.22), 0.94)
	var blobs := [
		[Vector3(0.0, 2.08, 0.0), 1.06], [Vector3(0.72, 1.70, 0.18), 0.74],
		[Vector3(-0.72, 1.74, -0.12), 0.78], [Vector3(0.12, 2.66, -0.22), 0.80],
		[Vector3(-0.30, 1.56, 0.55), 0.64],
	]
	for i in range(blobs.size()):
		var c := leaf.lerp(GRASS.lightened(0.10), float(i) * 0.18)
		var b_sph := _sphere(tree, blobs[i][0] * s, float(blobs[i][1]) * s, c, Vector3(1.0, 0.92, 1.0), 0.88)
		b_sph.material_override = _mat(c, 0.88, 0.0, 0.0, 0.22)
	if with_fruit:
		var rng := RandomNumberGenerator.new()
		rng.seed = int(pos.x * 100.0 + pos.z * 37.0) + 5000
		var fruit_mat := _mat(GOLD, 0.28, 1.15, 0.25)
		for _i in range(7):
			var a := rng.randf() * TAU
			var fp := Vector3(cos(a) * 0.95, rng.randf_range(1.5, 2.55), sin(a) * 0.95) * s
			var fruit := _sphere(tree, fp, 0.115 * s, GOLD)
			fruit.material_override = fruit_mat
			fruit.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	return tree


func _render_trees(animate_newest: bool = false) -> void:
	if _demo_mode:
		return # Demo mode never plants or claims persistent trees
	var shown: int = mini(_trees.size(), 24)
	for i in range(shown):
		var qid := str(_trees[i].get("questionId", i))
		if _tree_nodes.has(qid):
			continue
		var tree := _make_tree(_grove, _tree_slot(i), 0.94, GRASS_DARK, true)
		var label_text := "شجرة " + (_student_name if _student_name != "" else "البطل")
		_label3d(tree, label_text, Vector3(0.0, 3.40, 0.0), 42, Color(1.0, 0.94, 0.70), 0.0052)
		_tree_nodes[qid] = tree
		if animate_newest and i == shown - 1:
			tree.scale = Vector3.ONE * 0.05
			var tween := create_tween()
			tween.tween_property(tree, "scale", Vector3.ONE * 1.14, 0.85).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
			tween.tween_property(tree, "scale", Vector3.ONE, 0.30)
			_burst(tree.global_position + Vector3(0.0, 2.3, 0.0))


# ------------------------------------------------------------------ 5 lively courtyard NPCs

func _build_courtyard_npcs() -> void:
	# Courtyard teachers (the students are the real siblings, phase 2):
	# - أستاذ كريم (guide teacher near entrance, owns the mistake-notebook tree mission — ONLY courtyard NPC with "!" marker)
	# - أستاذة سلمى (friendly grove host near حديقة أشجاري)
	var specs := [
		["أستاذ كريم", Vector3(2.45, 0.0, -1.6), Vector3(2.45, 0.0, -1.6), "male", TEAL, GOLD, 1.0, false, true],
		["أستاذة سلمى", Vector3(-6.8, 0.0, 3.8), Vector3(-6.8, 0.0, 3.8), "female", Color(0.52, 0.34, 0.74), Color(0.14, 0.56, 0.50), 1.0, false, false],
	]
	for i in range(specs.size()):
		var npc := TeacherNPC.new()
		npc.position = specs[i][1]
		npc.rotation.y = 0.0
		add_child(npc)
		npc.build(specs[i][0], i, specs[i][3], specs[i][4], specs[i][5], _bold)
		npc.scale = Vector3.ONE * float(specs[i][6])
		var is_guide := bool(specs[i][8])
		npc.set_marker_visible(is_guide)
		if is_guide:
			npc.set_display_name("أستاذ كريم — مهمة الشجرة")
			npc.set_label_fade_range(16.0, 24.0)
			_guide_teacher = npc
		else:
			npc.set_label_fade_range(9.5, 14.5)
		npc.set_labels_visible(true)
		_courtyard_npcs.append({
			"node": npc,
			"home": specs[i][1],
			"patrol_to": specs[i][2],
			"roaming": bool(specs[i][7]),
			"phase": float(i) * 1.35,
		})


func _update_courtyard_npcs(player_pos: Vector3, delta: float) -> void:
	_update_npc_entries(_courtyard_npcs, player_pos, delta)
	_update_npc_entries(_student_npcs, player_pos, delta)


func _update_npc_entries(entries: Array[Dictionary], player_pos: Vector3, delta: float) -> void:
	for entry in entries:
		var npc = entry["node"] # TeacherNPC or StudentNPC (shared interface)
		if not is_instance_valid(npc):
			continue
		var walking_now := false
		if bool(entry["roaming"]):
			var dist_p := Vector2(npc.global_position.x - player_pos.x, npc.global_position.z - player_pos.z).length()
			# Pause strolling to wave warmly when the player comes close!
			if dist_p > 3.8:
				walking_now = true
				entry["phase"] = float(entry["phase"]) + delta * 0.36
				var t := 0.5 - 0.5 * cos(float(entry["phase"]))
				var home: Vector3 = entry["home"]
				var dest: Vector3 = entry["patrol_to"]
				var prev_pos: Vector3 = npc.position
				npc.position = home.lerp(dest, t)
				var move_v: Vector3 = npc.position - prev_pos
				if move_v.length_squared() > 0.000001:
					var move_yaw := atan2(move_v.x, move_v.z)
					npc.rotation.y = lerp_angle(npc.rotation.y, move_yaw, minf(1.0, delta * 5.0))
		npc.set_walking(walking_now)
		npc.update_npc(player_pos, delta)


# ------------------------------------------------------------------ real family (phase 2)

## Apply the server family payload: player wears their own appearance/size,
## siblings stand/roam in the courtyard with their names and levels.
## Payload is privacy-safe only (first name, gender, age band, appearance,
## level) — see src/lib/game-students.ts. Capped; quality step-down stays.
func _apply_family(body: Dictionary) -> void:
	var fam: Variant = body.get("family", {})
	if typeof(fam) != TYPE_DICTIONARY or (fam as Dictionary).is_empty():
		return
	_family = fam
	var player_data: Variant = _family.get("player", {})
	if typeof(player_data) == TYPE_DICTIONARY and not (player_data as Dictionary).is_empty():
		_player.apply_student(player_data, _bold)
	# Clear previous siblings (re-fetch / editor save refresh)
	for entry in _student_npcs:
		var old: Node = entry["node"]
		if is_instance_valid(old):
			old.queue_free()
	_student_npcs.clear()
	var siblings: Variant = _family.get("siblings", [])
	if typeof(siblings) != TYPE_ARRAY:
		return
	# Well-spaced courtyard spots with short non-overlapping strolls
	var spots := [
		[Vector3(6.6, 0.0, 9.2), Vector3(9.4, 0.0, 12.6)],
		[Vector3(-6.8, 0.0, 8.2), Vector3(-3.0, 0.0, 12.2)],
		[Vector3(8.6, 0.0, -1.2), Vector3(8.6, 0.0, 3.4)],
		[Vector3(-8.6, 0.0, -1.2), Vector3(-8.6, 0.0, 3.2)],
		[Vector3(4.6, 0.0, 13.8), Vector3(7.2, 0.0, 15.2)],
		[Vector3(-4.6, 0.0, 13.8), Vector3(-7.2, 0.0, 15.2)],
		[Vector3(10.6, 0.0, 6.2), Vector3(10.6, 0.0, 10.2)],
		[Vector3(-10.6, 0.0, 6.2), Vector3(-10.6, 0.0, 10.2)],
	]
	var shown := mini((siblings as Array).size(), mini(MAX_SIBLING_NPCS, spots.size()))
	for i in range(shown):
		var data: Variant = (siblings as Array)[i]
		if typeof(data) != TYPE_DICTIONARY:
			continue
		var npc := StudentNPC.new()
		npc.position = spots[i][0]
		npc.rotation.y = PI
		add_child(npc)
		npc.build(data, _bold)
		npc.set_label_fade_range(10.5, 16.0)
		npc.set_labels_visible(true)
		_student_npcs.append({
			"node": npc,
			"home": spots[i][0],
			"patrol_to": spots[i][1],
			# Alternate strolling / standing so the yard stays calm + fast
			"roaming": i % 2 == 0,
			"phase": float(i) * 1.35,
		})


func _build_confetti() -> void:
	_confetti = CPUParticles3D.new()
	_confetti.amount = 90
	_confetti.lifetime = 1.5
	_confetti.one_shot = true
	_confetti.explosiveness = 0.92
	_confetti.direction = Vector3(0.0, 1.0, 0.0)
	_confetti.spread = 44.0
	_confetti.initial_velocity_min = 3.2
	_confetti.initial_velocity_max = 6.2
	_confetti.gravity = Vector3(0.0, -6.5, 0.0)
	_confetti.scale_amount_min = 0.05
	_confetti.scale_amount_max = 0.11
	_confetti.color_ramp = _confetti_ramp()
	var quad := QuadMesh.new()
	quad.size = Vector2(0.14, 0.20)
	var m := StandardMaterial3D.new()
	m.vertex_color_use_as_albedo = true
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
	quad.material = m
	_confetti.mesh = quad
	_confetti.emitting = false
	add_child(_confetti)


func _confetti_ramp() -> Gradient:
	var g := Gradient.new()
	g.set_color(0, GOLD)
	g.add_point(0.35, TEAL.lightened(0.25))
	g.add_point(0.65, TERRA.lightened(0.20))
	g.set_color(1, Color(0.95, 0.55, 0.75))
	return g


func _burst(pos: Vector3) -> void:
	_confetti.global_position = pos
	_confetti.restart()
	_confetti.emitting = true


# ------------------------------------------------------------------ Arabic RTL HUD

func _style(bg: Color, radius: int = 16, border: Color = Color(0, 0, 0, 0), border_w: int = 0, pad_x: int = 14, pad_y: int = 8) -> StyleBoxFlat:
	var s := StyleBoxFlat.new()
	s.bg_color = bg
	s.corner_radius_top_left = radius
	s.corner_radius_top_right = radius
	s.corner_radius_bottom_left = radius
	s.corner_radius_bottom_right = radius
	s.content_margin_left = pad_x
	s.content_margin_right = pad_x
	s.content_margin_top = pad_y
	s.content_margin_bottom = pad_y
	if border_w > 0:
		s.border_color = border
		s.border_width_left = border_w
		s.border_width_right = border_w
		s.border_width_top = border_w
		s.border_width_bottom = border_w
	s.shadow_color = Color(0.02, 0.08, 0.07, 0.30)
	s.shadow_size = 6
	s.shadow_offset = Vector2(0, 2)
	return s


func _hud_label(text: String, size_px: int, color: Color, bold: bool = false) -> Label:
	var l := Label.new()
	l.text = text
	l.add_theme_font_override("font", _bold if bold else _font)
	l.add_theme_font_size_override("font_size", size_px)
	l.add_theme_color_override("font_color", color)
	l.text_direction = Control.TEXT_DIRECTION_RTL
	l.language = "ar"
	l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	return l


func _hud_button(text: String, bg: Color, fg: Color, size_px: int = 18, pad_x: int = 12, pad_y: int = 6, min_h: int = 40) -> Button:
	var b := Button.new()
	b.text = text
	b.add_theme_font_override("font", _bold)
	b.add_theme_font_size_override("font_size", size_px)
	b.add_theme_color_override("font_color", fg)
	b.add_theme_color_override("font_hover_color", fg)
	b.add_theme_color_override("font_pressed_color", fg)
	b.add_theme_stylebox_override("normal", _style(bg, 12, Color(0, 0, 0, 0), 0, pad_x, pad_y))
	b.add_theme_stylebox_override("hover", _style(bg.lightened(0.08), 12, Color(0, 0, 0, 0), 0, pad_x, pad_y))
	b.add_theme_stylebox_override("pressed", _style(bg.darkened(0.10), 12, Color(0, 0, 0, 0), 0, pad_x, pad_y))
	b.add_theme_stylebox_override("disabled", _style(bg.darkened(0.25), 12, Color(0, 0, 0, 0), 0, pad_x, pad_y))
	b.text_direction = Control.TEXT_DIRECTION_RTL
	b.language = "ar"
	b.custom_minimum_size = Vector2(0, min_h)
	return b


func _build_hud() -> void:
	var layer := CanvasLayer.new()
	add_child(layer)

	# Roaming HUD root (automatically hidden while Star Blaster Aim mode is active)
	_hud_main_root = Control.new()
	_hud_main_root.set_anchors_preset(Control.PRESET_FULL_RECT)
	_hud_main_root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	layer.add_child(_hud_main_root)

	# Top layout container — mathematically guarantees ZERO overlap between top bar, utility pills, FPS, demo badge, and courtyard button
	var top_margin := MarginContainer.new()
	top_margin.set_anchors_preset(Control.PRESET_TOP_WIDE)
	top_margin.add_theme_constant_override("margin_left", 10)
	top_margin.add_theme_constant_override("margin_right", 10)
	top_margin.add_theme_constant_override("margin_top", 8)
	top_margin.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_hud_main_root.add_child(top_margin)

	var top_stack := VBoxContainer.new()
	top_stack.add_theme_constant_override("separation", 6)
	top_stack.mouse_filter = Control.MOUSE_FILTER_IGNORE
	top_margin.add_child(top_stack)

	# Row 1: Slim centered objective pill (1 concise line + 1 tiny subline)
	var bar_center := HBoxContainer.new()
	bar_center.alignment = BoxContainer.ALIGNMENT_CENTER
	bar_center.mouse_filter = Control.MOUSE_FILTER_IGNORE
	top_stack.add_child(bar_center)

	_top_bar = PanelContainer.new()
	_top_bar.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	_top_bar.add_theme_stylebox_override("panel", _style(Color(0.03, 0.20, 0.18, 0.86), 14, Color(0.95, 0.72, 0.06, 0.50), 1, 14, 4))
	_top_bar.mouse_filter = Control.MOUSE_FILTER_IGNORE
	bar_center.add_child(_top_bar)

	var top_box := VBoxContainer.new()
	top_box.add_theme_constant_override("separation", 1)
	top_box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_top_bar.add_child(top_box)

	_objective_label = _hud_label("بنجهّز مدرستك الذهبية…", 17, Color.WHITE, true)
	_objective_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_objective_label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	top_box.add_child(_objective_label)

	_status_label = _hud_label("", 13, Color(1.0, 0.90, 0.56))
	_status_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_status_label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	top_box.add_child(_status_label)

	# Row 2: Left compact utility cluster (2 short rows + FPS badge) and Right status/return cluster
	var util_row := HBoxContainer.new()
	util_row.add_theme_constant_override("separation", 8)
	util_row.mouse_filter = Control.MOUSE_FILTER_IGNORE
	top_stack.add_child(util_row)

	var left_col := VBoxContainer.new()
	left_col.add_theme_constant_override("separation", 5)
	left_col.mouse_filter = Control.MOUSE_FILTER_IGNORE
	util_row.add_child(left_col)

	var btn_row_1 := HBoxContainer.new()
	btn_row_1.add_theme_constant_override("separation", 5)
	btn_row_1.mouse_filter = Control.MOUSE_FILTER_IGNORE
	left_col.add_child(btn_row_1)

	_old_btn = _hud_button("المدرسة القديمة", Color(0.98, 0.98, 0.96, 0.90), TEAL_DARK, 13, 10, 4, 30)
	_old_btn.pressed.connect(func() -> void: _open_url("/game3d/"))
	btn_row_1.add_child(_old_btn)

	_exit_btn = _hud_button("لرفيق", Color(0.98, 0.98, 0.96, 0.90), TEAL_DARK, 13, 10, 4, 30)
	_exit_btn.pressed.connect(func() -> void: _open_url("/"))
	btn_row_1.add_child(_exit_btn)

	var btn_row_2 := HBoxContainer.new()
	btn_row_2.add_theme_constant_override("separation", 5)
	btn_row_2.mouse_filter = Control.MOUSE_FILTER_IGNORE
	left_col.add_child(btn_row_2)

	_quality_btn = _hud_button("الجودة: متوسطة", Color(0.98, 0.98, 0.96, 0.90), TEAL_DARK, 13, 10, 4, 30)
	_quality_btn.pressed.connect(func() -> void:
		var next_q := (_settings.quality + 1) % 3
		_settings.set_quality(next_q, true)
		_apply_env_quality()
		_audio.play_click())
	btn_row_2.add_child(_quality_btn)

	_mute_btn = _hud_button("صوت: شغّال", Color(0.98, 0.98, 0.96, 0.90), TEAL_DARK, 13, 10, 4, 30)
	_mute_btn.pressed.connect(func() -> void:
		var next_m := not _settings.muted
		_settings.set_muted(next_m)
		_audio.set_muted(next_m)
		_mute_btn.text = "صوت: صامت" if next_m else "صوت: شغّال"
		if not next_m:
			_audio.play_click())
	btn_row_2.add_child(_mute_btn)
	_mute_btn.text = "صوت: صامت" if _settings.muted else "صوت: شغّال"

	_look_btn = _hud_button("شكلي", GOLD, INK, 13, 10, 4, 30)
	_look_btn.pressed.connect(_open_appearance_editor)
	btn_row_2.add_child(_look_btn)

	# Always-visible crisp FPS pill seated cleanly underneath the compact button rows
	var fps_pill := PanelContainer.new()
	fps_pill.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
	fps_pill.add_theme_stylebox_override("panel", _style(Color(0.03, 0.14, 0.13, 0.78), 10, Color(1, 1, 1, 0.18), 1, 10, 3))
	fps_pill.mouse_filter = Control.MOUSE_FILTER_IGNORE
	left_col.add_child(fps_pill)

	_fps_label = _hud_label("FPS 60 • متوسطة", 12, Color(0.94, 0.98, 0.96), true)
	_fps_label.autowrap_mode = TextServer.AUTOWRAP_OFF
	_fps_label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	fps_pill.add_child(_fps_label)

	var spacer := Control.new()
	spacer.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	spacer.mouse_filter = Control.MOUSE_FILTER_IGNORE
	util_row.add_child(spacer)

	var right_col := VBoxContainer.new()
	right_col.add_theme_constant_override("separation", 5)
	right_col.mouse_filter = Control.MOUSE_FILTER_IGNORE
	util_row.add_child(right_col)

	# Demo mode badge (compact chip, right-aligned, zero overlap)
	_demo_badge = PanelContainer.new()
	_demo_badge.size_flags_horizontal = Control.SIZE_SHRINK_END
	_demo_badge.add_theme_stylebox_override("panel", _style(Color(0.76, 0.34, 0.12, 0.92), 11, GOLD, 1, 10, 4))
	_demo_badge.visible = _demo_mode
	_demo_badge.mouse_filter = Control.MOUSE_FILTER_IGNORE
	right_col.add_child(_demo_badge)

	_demo_badge_label = _hud_label("وضع تجريبي — بدون XP أو أشجار", 12, Color.WHITE, true)
	_demo_badge_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_demo_badge_label.autowrap_mode = TextServer.AUTOWRAP_OFF
	_demo_badge_label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_demo_badge.add_child(_demo_badge_label)

	# Prominent «ارجع للساحة» button when inside a classroom or corridor
	_courtyard_btn = _hud_button("ارجع للساحة", GOLD, INK, 16, 14, 6, 38)
	_courtyard_btn.size_flags_horizontal = Control.SIZE_SHRINK_END
	_courtyard_btn.visible = false
	_courtyard_btn.pressed.connect(_return_to_courtyard)
	right_col.add_child(_courtyard_btn)

	# Bottom-right Interact button (clear action label for classroom question vs guide mission)
	_interact_btn = _hud_button("مهمة الشجرة", GOLD, INK, 20, 18, 10, 54)
	_interact_btn.set_anchors_preset(Control.PRESET_BOTTOM_RIGHT)
	_interact_btn.offset_left = -268
	_interact_btn.offset_right = -16
	_interact_btn.offset_top = -82
	_interact_btn.offset_bottom = -22
	_interact_btn.visible = false
	_interact_btn.pressed.connect(_try_interact)
	_hud_main_root.add_child(_interact_btn)

	# Bottom-left Touch Joystick + Run toggle button
	_joy_base = Panel.new()
	_joy_base.custom_minimum_size = Vector2(124, 124)
	_joy_base.set_anchors_preset(Control.PRESET_BOTTOM_LEFT)
	_joy_base.offset_left = 18
	_joy_base.offset_top = -148
	_joy_base.offset_right = 142
	_joy_base.offset_bottom = -24
	_joy_base.add_theme_stylebox_override("panel", _style(Color(1, 1, 1, 0.20), 62, Color(1, 1, 1, 0.48), 2, 0, 0))
	_joy_base.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_hud_main_root.add_child(_joy_base)

	_joy_knob = Panel.new()
	_joy_knob.set_anchors_preset(Control.PRESET_BOTTOM_LEFT)
	_joy_knob.offset_left = 56
	_joy_knob.offset_top = -110
	_joy_knob.offset_right = 104
	_joy_knob.offset_bottom = -62
	_joy_knob.add_theme_stylebox_override("panel", _style(Color(1, 1, 1, 0.62), 24, Color(0, 0, 0, 0), 0, 0, 0))
	_joy_knob.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_hud_main_root.add_child(_joy_knob)

	_run_btn = _hud_button("جري", Color(0.06, 0.39, 0.34, 0.90), Color.WHITE, 16, 12, 6, 44)
	_run_btn.set_anchors_preset(Control.PRESET_BOTTOM_LEFT)
	_run_btn.offset_left = 154
	_run_btn.offset_right = 226
	_run_btn.offset_top = -76
	_run_btn.offset_bottom = -28
	_run_btn.toggle_mode = true
	_run_btn.toggled.connect(func(on: bool) -> void:
		_player.virtual_run = on
		_run_btn.text = "يجري!" if on else "جري"
		_audio.play_click())
	_hud_main_root.add_child(_run_btn)

	_build_aim_hud(layer)
	_build_start_overlay(layer)
	_build_mission_panel(layer)
	_build_appearance_editor(layer)

	# Styled Toast Banner (top-most layer so 404/status notices are always crisp & readable)
	_toast_panel = PanelContainer.new()
	_toast_panel.set_anchors_preset(Control.PRESET_CENTER_BOTTOM)
	_toast_panel.offset_left = -300
	_toast_panel.offset_right = 300
	_toast_panel.offset_top = -176
	_toast_panel.offset_bottom = -124
	_toast_panel.add_theme_stylebox_override("panel", _style(Color(0.04, 0.22, 0.20, 0.94), 16, GOLD, 2, 18, 10))
	_toast_panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_toast_panel.visible = false
	layer.add_child(_toast_panel)

	_toast_label = _hud_label("", 18, Color.WHITE, true)
	_toast_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_toast_label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_toast_panel.add_child(_toast_label)


func _update_responsive_hud() -> void:
	var vp := get_viewport().get_visible_rect().size
	var portrait := vp.y > vp.x
	# With stretch/aspect=expand, a 390x844 phone has a logical canvas of ~1280x2770 (scaled ~0.305x).
	# Scaling portrait HUD typography & controls up keeps them crisp, readable, and thumb-friendly!
	var p_scale := clampf(vp.y / 1100.0, 1.45, 2.25) if portrait else 1.0
	if _top_bar:
		_top_bar.custom_minimum_size = Vector2(minf(vp.x - 24.0, (vp.x - 28.0) if portrait else 660.0), 0)
	if _objective_label:
		_objective_label.add_theme_font_size_override("font_size", int(round(15.0 * p_scale)))
	if _status_label:
		_status_label.add_theme_font_size_override("font_size", int(round(12.0 * p_scale)))
	var util_fs := int(round(13.0 * p_scale))
	var util_h := int(round(30.0 * p_scale))
	for b in [_old_btn, _exit_btn, _quality_btn, _mute_btn, _look_btn]:
		if b:
			b.add_theme_font_size_override("font_size", util_fs)
			b.custom_minimum_size = Vector2(0, util_h)
	if _fps_label:
		_fps_label.add_theme_font_size_override("font_size", int(round(12.0 * p_scale)))
	if _demo_badge_label:
		_demo_badge_label.add_theme_font_size_override("font_size", int(round(12.0 * p_scale)))
	if _courtyard_btn:
		_courtyard_btn.add_theme_font_size_override("font_size", int(round(16.0 * p_scale)))
		_courtyard_btn.custom_minimum_size = Vector2(0, int(round(38.0 * p_scale)))
	var dlg_w := minf(vp.x - 36.0, 1080.0 if portrait else 580.0)
	var dlg_h := minf(vp.y - 80.0, 820.0 if portrait else 420.0)
	if _start_overlay:
		_start_overlay.offset_left = -dlg_w * 0.5
		_start_overlay.offset_right = dlg_w * 0.5
		_start_overlay.offset_top = -dlg_h * 0.5
		_start_overlay.offset_bottom = dlg_h * 0.5
	if _start_title:
		_start_title.add_theme_font_size_override("font_size", int(round(30.0 * (1.55 if portrait else 1.0))))
	if _start_body:
		_start_body.add_theme_font_size_override("font_size", int(round(19.0 * (1.55 if portrait else 1.0))))
	if _start_hint:
		_start_hint.add_theme_font_size_override("font_size", int(round(15.0 * (1.45 if portrait else 1.0))))
	if _start_btn:
		_start_btn.add_theme_font_size_override("font_size", int(round(23.0 * (1.55 if portrait else 1.0))))
		_start_btn.custom_minimum_size = Vector2(0, int(round(56.0 * (1.65 if portrait else 1.0))))
	if _start_old_btn:
		_start_old_btn.add_theme_font_size_override("font_size", int(round(17.0 * (1.45 if portrait else 1.0))))
		_start_old_btn.custom_minimum_size = Vector2(0, int(round(42.0 * (1.55 if portrait else 1.0))))
	var mp_w := minf(vp.x - 36.0, 1100.0 if portrait else 640.0)
	var mp_h := minf(vp.y - 80.0, 1020.0 if portrait else 580.0)
	if _mission_panel:
		_mission_panel.offset_left = -mp_w * 0.5
		_mission_panel.offset_right = mp_w * 0.5
		_mission_panel.offset_top = -mp_h * 0.5
		_mission_panel.offset_bottom = mp_h * 0.5
	var fb_w := minf(vp.x - 36.0, 1080.0 if portrait else 620.0)
	if _aim_feedback_panel:
		_aim_feedback_panel.offset_left = -fb_w * 0.5
		_aim_feedback_panel.offset_right = fb_w * 0.5
	var toast_w := minf(vp.x - 40.0, 1060.0 if portrait else 560.0)
	if _toast_panel:
		_toast_panel.offset_left = -toast_w * 0.5
		_toast_panel.offset_right = toast_w * 0.5
		_toast_panel.offset_top = -340.0 if portrait else -176.0
		_toast_panel.offset_bottom = -230.0 if portrait else -124.0
	if _toast_label:
		_toast_label.add_theme_font_size_override("font_size", int(round(18.0 * (1.65 if portrait else 1.0))))
	if _joy_base and _joy_knob and _run_btn:
		if portrait:
			_joy_base.offset_left = 34
			_joy_base.offset_top = -270
			_joy_base.offset_right = 244
			_joy_base.offset_bottom = -60
			_joy_base.add_theme_stylebox_override("panel", _style(Color(1, 1, 1, 0.22), 105, Color(1, 1, 1, 0.52), 3, 0, 0))
			_joy_knob.offset_left = 99
			_joy_knob.offset_top = -205
			_joy_knob.offset_right = 179
			_joy_knob.offset_bottom = -125
			_joy_knob.add_theme_stylebox_override("panel", _style(Color(1, 1, 1, 0.64), 40, Color(0, 0, 0, 0), 0, 0, 0))
			_run_btn.offset_left = 266
			_run_btn.offset_right = 410
			_run_btn.offset_top = -170
			_run_btn.offset_bottom = -78
			_run_btn.add_theme_font_size_override("font_size", 30)
		else:
			_joy_base.offset_left = 18
			_joy_base.offset_top = -148
			_joy_base.offset_right = 142
			_joy_base.offset_bottom = -24
			_joy_base.add_theme_stylebox_override("panel", _style(Color(1, 1, 1, 0.20), 62, Color(1, 1, 1, 0.48), 2, 0, 0))
			_joy_knob.offset_left = 56
			_joy_knob.offset_top = -110
			_joy_knob.offset_right = 104
			_joy_knob.offset_bottom = -62
			_joy_knob.add_theme_stylebox_override("panel", _style(Color(1, 1, 1, 0.62), 24, Color(0, 0, 0, 0), 0, 0, 0))
			_run_btn.offset_left = 154
			_run_btn.offset_right = 226
			_run_btn.offset_top = -76
			_run_btn.offset_bottom = -28
			_run_btn.add_theme_font_size_override("font_size", 16)
	if _aim_fire_btn and _aim_touch_btn and _aim_close_btn:
		if portrait:
			_aim_fire_btn.offset_left = -260
			_aim_fire_btn.offset_right = 260
			_aim_fire_btn.offset_top = -270
			_aim_fire_btn.offset_bottom = -164
			_aim_fire_btn.add_theme_font_size_override("font_size", 36)
			_aim_touch_btn.offset_left = 28
			_aim_touch_btn.offset_right = 360
			_aim_touch_btn.offset_top = -134
			_aim_touch_btn.offset_bottom = -44
			_aim_touch_btn.add_theme_font_size_override("font_size", 30)
			_aim_close_btn.offset_left = -270
			_aim_close_btn.offset_right = -28
			_aim_close_btn.offset_top = -134
			_aim_close_btn.offset_bottom = -44
			_aim_close_btn.add_theme_font_size_override("font_size", 30)
		else:
			_aim_fire_btn.offset_left = -136
			_aim_fire_btn.offset_right = 136
			_aim_fire_btn.offset_top = -84
			_aim_fire_btn.offset_bottom = -22
			_aim_fire_btn.add_theme_font_size_override("font_size", 22)
			_aim_touch_btn.offset_left = 18
			_aim_touch_btn.offset_right = 186
			_aim_touch_btn.offset_top = -74
			_aim_touch_btn.offset_bottom = -24
			_aim_touch_btn.add_theme_font_size_override("font_size", 17)
			_aim_close_btn.offset_left = -138
			_aim_close_btn.offset_right = -18
			_aim_close_btn.offset_top = -74
			_aim_close_btn.offset_bottom = -24
			_aim_close_btn.add_theme_font_size_override("font_size", 17)
	if _editor_panel:
		if portrait:
			_editor_panel.set_anchors_preset(Control.PRESET_CENTER_BOTTOM)
			_editor_panel.offset_left = -vp.x * 0.5 + 14.0
			_editor_panel.offset_right = vp.x * 0.5 - 14.0
			_editor_panel.offset_top = -vp.y * 0.56
			_editor_panel.offset_bottom = -18.0
		else:
			_editor_panel.set_anchors_preset(Control.PRESET_CENTER_LEFT)
			_editor_panel.offset_left = 14.0
			_editor_panel.offset_right = minf(540.0, vp.x * 0.46)
			_editor_panel.offset_top = -vp.y * 0.44
			_editor_panel.offset_bottom = vp.y * 0.44
	if _interact_btn:
		if portrait:
			_interact_btn.offset_left = -460
			_interact_btn.offset_right = -28
			_interact_btn.offset_top = -172
			_interact_btn.offset_bottom = -64
			_interact_btn.add_theme_font_size_override("font_size", 32)
		else:
			_interact_btn.offset_left = -262
			_interact_btn.offset_right = -16
			_interact_btn.offset_top = -82
			_interact_btn.offset_bottom = -22
			_interact_btn.add_theme_font_size_override("font_size", 20)


func _centered_panel(layer: CanvasLayer, width: float, height: float = 480.0) -> PanelContainer:
	var panel := PanelContainer.new()
	panel.set_anchors_preset(Control.PRESET_CENTER)
	panel.offset_left = -width / 2.0
	panel.offset_right = width / 2.0
	panel.offset_top = -height / 2.0
	panel.offset_bottom = height / 2.0
	panel.add_theme_stylebox_override("panel", _style(Color(1.0, 0.99, 0.95, 0.98), 22, TEAL, 3, 20, 16))
	layer.add_child(panel)
	return panel


func _build_start_overlay(layer: CanvasLayer) -> void:
	_start_overlay = _centered_panel(layer, 600, 460)
	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", 12)
	box.alignment = BoxContainer.ALIGNMENT_CENTER
	_start_overlay.add_child(box)
	_start_title = _hud_label("مدرسة رفيق — النسخة الذهبية", 30, TEAL_DARK, true)
	_start_title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	box.add_child(_start_title)
	_start_body = _hud_label("• ادخل أي فصل وكلّم معلمه لسؤال من مادة الفصل فقط.\n• كلّم أستاذ كريم في الساحة لمهمة الشجرة من دفتر الأخطاء!\nصوّب ببلاستر النجوم أو اختر باللمس.", 19, INK)
	_start_body.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	box.add_child(_start_body)
	_start_hint = _hud_label("المشي: WASD / الأسهم / عصا اللمس • الكاميرا: اسحب • التفاعل: E", 15, Color(0.36, 0.40, 0.44))
	_start_hint.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	box.add_child(_start_hint)
	_start_btn = _hud_button("ابدأ الاستكشاف", TEAL, Color.WHITE, 23, 18, 10, 56)
	_start_btn.pressed.connect(_on_start_pressed)
	box.add_child(_start_btn)
	_start_old_btn = _hud_button("أو العب في المدرسة القديمة", Color(0.92, 0.95, 0.94), TEAL_DARK, 17, 14, 8, 42)
	_start_old_btn.pressed.connect(func() -> void: _open_url("/game3d/"))
	box.add_child(_start_old_btn)


func _build_mission_panel(layer: CanvasLayer) -> void:
	# 2D Touch-Choice Alternative panel (supports BOTH classroom subject questions & guide tree mission)
	_mission_panel = _centered_panel(layer, 640, 560)
	_mission_panel.visible = false
	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", 10)
	_mission_panel.add_child(box)
	_mission_title = _hud_label("اختيار باللمس", 24, TEAL_DARK, true)
	_mission_title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	box.add_child(_mission_title)
	_mission_prompt = _hud_label("", 21, INK, true)
	_mission_prompt.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	box.add_child(_mission_prompt)
	_options_box = VBoxContainer.new()
	_options_box.add_theme_constant_override("separation", 5)
	box.add_child(_options_box)
	_feedback_label = _hud_label("", 18, TEAL_DARK)
	_feedback_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	box.add_child(_feedback_label)
	var footer := HBoxContainer.new()
	footer.add_theme_constant_override("separation", 10)
	footer.alignment = BoxContainer.ALIGNMENT_CENTER
	box.add_child(footer)
	_mission_back_aim_btn = _hud_button("بلاستر النجوم", TEAL, Color.WHITE, 17, 14, 6, 44)
	_mission_back_aim_btn.pressed.connect(func() -> void:
		if _aim_active and not _graded_for_question:
			_panel_open = false
			_mission_panel.visible = false
			_aim_layer.visible = true
			_aim_crosshair_ctrl.visible = true
			_audio.play_click())
	footer.add_child(_mission_back_aim_btn)
	_mission_next_btn = _hud_button("سؤال تاني من نفس المادة", TEAL, Color.WHITE, 17, 14, 6, 44)
	_mission_next_btn.visible = false
	_mission_next_btn.pressed.connect(_fetch_another_classroom_question)
	footer.add_child(_mission_next_btn)
	_mission_close_btn = _hud_button("إغلاق", Color(0.92, 0.95, 0.94), TEAL_DARK, 17, 16, 6, 44)
	_mission_close_btn.pressed.connect(_close_mission)
	footer.add_child(_mission_close_btn)


func _build_aim_hud(layer: CanvasLayer) -> void:
	_aim_layer = Control.new()
	_aim_layer.set_anchors_preset(Control.PRESET_FULL_RECT)
	_aim_layer.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_aim_layer.visible = false
	layer.add_child(_aim_layer)

	# Fullscreen playfield catching mouse/touch aiming & firing
	_aim_playfield = Control.new()
	_aim_playfield.set_anchors_preset(Control.PRESET_FULL_RECT)
	_aim_playfield.mouse_filter = Control.MOUSE_FILTER_STOP
	_aim_playfield.gui_input.connect(_on_aim_playfield_input)
	_aim_layer.add_child(_aim_playfield)

	# Procedural Star Reticle Crosshair
	_aim_crosshair_ctrl = Control.new()
	_aim_crosshair_ctrl.set_anchors_preset(Control.PRESET_FULL_RECT)
	_aim_crosshair_ctrl.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_aim_crosshair_ctrl.draw.connect(_draw_aim_crosshair)
	_aim_layer.add_child(_aim_crosshair_ctrl)

	# Compact top Arabic RTL question banner during Star Blaster Aim Mode
	var banner := PanelContainer.new()
	banner.set_anchors_preset(Control.PRESET_TOP_WIDE)
	banner.offset_left = 14
	banner.offset_right = -14
	banner.offset_top = 8
	banner.add_theme_stylebox_override("panel", _style(Color(0.03, 0.20, 0.18, 0.94), 18, GOLD, 2, 16, 8))
	banner.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_aim_layer.add_child(banner)
	var b_box := VBoxContainer.new()
	b_box.add_theme_constant_override("separation", 2)
	b_box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	banner.add_child(b_box)
	_aim_title_label = _hud_label("بلاستر النجوم", 16, GOLD, true)
	_aim_title_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_aim_title_label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	b_box.add_child(_aim_title_label)
	_aim_prompt_label = _hud_label("", 22, Color.WHITE, true)
	_aim_prompt_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_aim_prompt_label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	b_box.add_child(_aim_prompt_label)

	# Bottom aim action toolbar (Fire button + Touch-Choice alternative + Close; repositioned responsively)
	_aim_fire_btn = _hud_button("أطلق النجوم", GOLD, INK, 22, 18, 8, 56)
	_aim_fire_btn.set_anchors_preset(Control.PRESET_CENTER_BOTTOM)
	_aim_fire_btn.pressed.connect(_try_fire_star_blaster)
	_aim_layer.add_child(_aim_fire_btn)

	_aim_touch_btn = _hud_button("اختيار باللمس", Color(1, 1, 1, 0.94), TEAL_DARK, 17, 14, 6, 46)
	_aim_touch_btn.set_anchors_preset(Control.PRESET_BOTTOM_LEFT)
	_aim_touch_btn.pressed.connect(_open_touch_choice_fallback)
	_aim_layer.add_child(_aim_touch_btn)

	_aim_close_btn = _hud_button("خروج", Color(0.84, 0.32, 0.22, 0.94), Color.WHITE, 17, 14, 6, 46)
	_aim_close_btn.set_anchors_preset(Control.PRESET_BOTTOM_RIGHT)
	_aim_close_btn.pressed.connect(_close_mission)
	_aim_layer.add_child(_aim_close_btn)

	# Feedback overlay card shown after server grading
	_aim_feedback_panel = PanelContainer.new()
	_aim_feedback_panel.set_anchors_preset(Control.PRESET_CENTER_BOTTOM)
	_aim_feedback_panel.offset_left = -310
	_aim_feedback_panel.offset_right = 310
	_aim_feedback_panel.offset_top = -256
	_aim_feedback_panel.offset_bottom = -20
	_aim_feedback_panel.add_theme_stylebox_override("panel", _style(Color(1.0, 0.99, 0.95, 0.98), 22, TEAL, 3, 20, 14))
	_aim_feedback_panel.visible = false
	_aim_layer.add_child(_aim_feedback_panel)
	var fb_box := VBoxContainer.new()
	fb_box.add_theme_constant_override("separation", 5)
	fb_box.alignment = BoxContainer.ALIGNMENT_CENTER
	_aim_feedback_panel.add_child(fb_box)
	_aim_feedback_title = _hud_label("", 24, TEAL_DARK, true)
	_aim_feedback_title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	fb_box.add_child(_aim_feedback_title)
	_aim_feedback_body = _hud_label("", 18, INK)
	_aim_feedback_body.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	fb_box.add_child(_aim_feedback_body)
	var fb_actions := HBoxContainer.new()
	fb_actions.add_theme_constant_override("separation", 10)
	fb_actions.alignment = BoxContainer.ALIGNMENT_CENTER
	fb_box.add_child(fb_actions)
	_aim_feedback_next_btn = _hud_button("سؤال تاني من نفس المادة", TEAL, Color.WHITE, 18, 16, 8, 48)
	_aim_feedback_next_btn.visible = false
	_aim_feedback_next_btn.pressed.connect(_fetch_another_classroom_question)
	fb_actions.add_child(_aim_feedback_next_btn)
	_aim_feedback_action_btn = _hud_button("إغلاق", Color(0.92, 0.95, 0.94), TEAL_DARK, 18, 18, 8, 48)
	_aim_feedback_action_btn.pressed.connect(_close_mission)
	fb_actions.add_child(_aim_feedback_action_btn)


func _draw_aim_crosshair() -> void:
	var c := _crosshair_pos
	var pulse := sin(_time * 7.0) * 1.6 if _crosshair_locked else 0.0
	var fire_expand := _crosshair_fire_pulse * 12.0
	var outer_r := (18.0 if _crosshair_locked else 14.5) + pulse + fire_expand
	var ring_col := Color(1.0, 0.86, 0.14, 0.90) if _crosshair_locked else Color(0.95, 0.99, 1.0, 0.78)
	var shadow_col := Color(0.03, 0.12, 0.14, 0.62)

	_aim_crosshair_ctrl.draw_arc(c, outer_r, 0.0, TAU, 32, shadow_col, 3.6, true)
	_aim_crosshair_ctrl.draw_arc(c, outer_r, 0.0, TAU, 32, ring_col, 2.0, true)

	if _crosshair_fire_pulse > 0.05:
		var br := outer_r + (1.0 - _crosshair_fire_pulse) * 24.0
		_aim_crosshair_ctrl.draw_arc(c, br, 0.0, TAU, 24, Color(1.0, 0.90, 0.24, _crosshair_fire_pulse * 0.78), 2.4, true)

	var dot_r := 2.4 if _crosshair_locked else 1.8
	_aim_crosshair_ctrl.draw_circle(c, dot_r + 1.2, shadow_col)
	_aim_crosshair_ctrl.draw_circle(c, dot_r, ring_col)

	for ang in [0.0, PI * 0.5, PI, PI * 1.5]:
		var dir := Vector2(cos(ang), sin(ang))
		var p1 := c + dir * (outer_r + 3.0)
		var p2 := c + dir * (outer_r + 10.0)
		_aim_crosshair_ctrl.draw_line(p1, p2, shadow_col, 3.0, true)
		_aim_crosshair_ctrl.draw_line(p1, p2, ring_col, 1.6, true)


func _show_toast(text: String, duration: float = 3.6, is_alert: bool = false) -> void:
	_last_toast_text = text
	_toast_label.text = text
	_toast_time = duration
	if _toast_panel:
		var bg := Color(0.56, 0.18, 0.12, 0.95) if is_alert else Color(0.04, 0.22, 0.20, 0.94)
		_toast_panel.add_theme_stylebox_override("panel", _style(bg, 16, GOLD, 2, 18, 10))
		_toast_panel.visible = text != ""


func _open_url(url: String) -> void:
	if OS.has_feature("web"):
		JavaScriptBridge.eval("window.location.href = %s;" % JSON.stringify(url), true)
	else:
		OS.shell_open("https://study.claimer.cc" + url)


# ------------------------------------------------------------------ character editor (phase 3)

func _build_appearance_editor(layer: CanvasLayer) -> void:
	_editor_panel = PanelContainer.new()
	_editor_panel.set_anchors_preset(Control.PRESET_CENTER_LEFT)
	_editor_panel.add_theme_stylebox_override("panel", _style(Color(1.0, 0.99, 0.96, 0.97), 20, GOLD, 2, 16, 14))
	_editor_panel.visible = false
	layer.add_child(_editor_panel)

	var scroll := ScrollContainer.new()
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	_editor_panel.add_child(scroll)
	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", 5)
	box.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	scroll.add_child(box)

	var title := _hud_label("شكلي في الساحة", 22, TEAL_DARK, true)
	title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	box.add_child(title)
	var hint := _hud_label("اختار وشوف نفسك على طول — بيتحفظ فوراً وبيظهر عند إخواتك", 14, INK)
	hint.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	hint.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	box.add_child(hint)
	_editor_status = _hud_label("", 14, TEAL, true)
	_editor_status.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	box.add_child(_editor_status)

	for field in AppearanceCatalog.FIELDS:
		var lbl := _hud_label(str(AppearanceCatalog.FIELD_LABELS[field]), 16, TEAL_DARK, true)
		box.add_child(lbl)
		var flow := HFlowContainer.new()
		flow.add_theme_constant_override("h_separation", 6)
		flow.add_theme_constant_override("v_separation", 6)
		box.add_child(flow)
		for opt in AppearanceCatalog.OPTIONS[field]:
			var oid := str(opt[0])
			var bg := Color.html(str(opt[2]))
			# Light swatches need dark text; dark swatches light text
			var fg := INK if bg.get_luminance() > 0.55 else Color.WHITE
			var b := _hud_button(str(opt[1]), bg, fg, 13, 8, 4, 36)
			var f := field
			var o := oid
			b.pressed.connect(func() -> void: _pick_appearance(f, o))
			flow.add_child(b)
			_editor_option_btns[field + ":" + oid] = b

	var close_btn := _hud_button("خلصت — ارجع للساحة", TEAL, Color.WHITE, 18, 14, 8, 48)
	close_btn.pressed.connect(_close_appearance_editor)
	box.add_child(close_btn)


func _refresh_editor_buttons() -> void:
	var current := _player.student_appearance
	for key in _editor_option_btns.keys():
		var parts := str(key).split(":")
		var b: Button = _editor_option_btns[key]
		var selected := str(current.get(parts[0], "")) == parts[1]
		for opt in AppearanceCatalog.OPTIONS[parts[0]]:
			if str(opt[0]) == parts[1]:
				b.text = ("✓ " if selected else "") + str(opt[1])
		b.modulate = Color(1.15, 1.08, 0.75) if selected else Color.WHITE


func _open_appearance_editor() -> void:
	_audio.play_click()
	if not _started or _aim_active or _panel_open:
		return
	if _in_wing or _current_classroom_idx >= 0:
		_show_toast("ارجع للساحة الأول عشان تعدّل شكلك")
		return
	_editor_open = true
	_editor_saved_pos = _player.position
	_editor_saved_yaw = _player._model_root.rotation.y if _player._model_root else PI
	_editor_saved_orbit_yaw = _player.orbit_yaw
	_editor_saved_orbit_pitch = _player.orbit_pitch
	# Frame the player beside the panel, facing the camera = live preview
	var portrait := get_viewport().get_visible_rect().size.y > get_viewport().get_visible_rect().size.x
	_player.position = Vector3(0.0 if portrait else 2.6, 0.05, 7.6)
	_player.velocity = Vector3.ZERO
	_player.orbit_yaw = 0.0
	_player.orbit_pitch = -0.10
	if portrait:
		# Closer, low camera so the preview stays above the bottom sheet
		_player.set_camera_zone("classroom")
		_player.camera_offset_y = -1.05
	_player.set_facing_yaw(0.0)
	_player.input_enabled = false
	_player.virtual_move = Vector2.ZERO
	_player.snap_camera()
	_interact_btn.visible = false
	_toast_time = 0.0
	if _toast_panel:
		_toast_panel.visible = false
	_player.set_name_label_visible(false)
	_editor_status.text = "وضع تجريبي — الشكل مش هيتحفظ" if _demo_mode else ""
	_refresh_editor_buttons()
	_editor_panel.visible = true
	_update_responsive_hud()
	_publish_qa_state()


func _close_appearance_editor() -> void:
	if not _editor_open:
		return
	_audio.play_click()
	_editor_open = false
	_editor_panel.visible = false
	_player.set_name_label_visible(true)
	_player.position = _editor_saved_pos
	_player.velocity = Vector3.ZERO
	_player.orbit_yaw = _editor_saved_orbit_yaw
	_player.orbit_pitch = _editor_saved_orbit_pitch
	_player.set_facing_yaw(_editor_saved_yaw)
	_player.set_camera_zone("courtyard")
	_player.camera_offset_y = 0.0
	_player.input_enabled = _started
	_player.snap_camera()
	_publish_qa_state()


func _pick_appearance(field: String, oid: String) -> void:
	if not _editor_open:
		return
	_audio.play_click()
	var prev: Dictionary = _player.student_appearance.duplicate(true)
	var next: Dictionary = prev.duplicate(true)
	next[field] = oid
	# Live preview on the player model immediately
	_player.apply_student({
		"name": _player.student_name, "gender": _player.student_gender,
		"ageBand": _player.student_age_band, "level": _player.student_level,
		"appearance": next,
	}, _bold)
	_player.set_facing_yaw(0.0)
	_refresh_editor_buttons()
	_editor_save_seq += 1
	var seq := _editor_save_seq
	_editor_status.text = "بيتحفظ…"
	_api.save_appearance(next, func(status: int, body: Dictionary) -> void:
		if seq != _editor_save_seq:
			return
		if status == 200:
			_editor_status.text = "اتطبق في التجريبي (مش بيتحفظ)" if _demo_mode else "اتحفظ ✓ هيظهر عند إخواتك في الساحة"
			_publish_qa_state()
		else:
			# Revert so game and server never disagree
			_player.apply_student({
				"name": _player.student_name, "gender": _player.student_gender,
				"ageBand": _player.student_age_band, "level": _player.student_level,
				"appearance": prev,
			}, _bold)
			_player.set_facing_yaw(0.0)
			_refresh_editor_buttons()
			_editor_status.text = str(body.get("error", "تعذر الحفظ — جرّب تاني"))
	)


# ------------------------------------------------------------------ API & session flow

func _fetch_golden() -> void:
	_api.fetch_golden(func(status: int, body: Dictionary) -> void:
		_loaded = true
		_demo_mode = _api.demo_mode or bool(body.get("demo", false))
		if _demo_badge:
			_demo_badge.visible = _demo_mode
		if status == 401 or bool(body.get("loginRequired", false)):
			_login_required = true
			_objective_label.text = "سجّل دخولك في رفيق الأول عشان فصولك ومهمتك يتحفظوا باسمك"
			_start_body.text = "النسخة الذهبية محتاجة دخول الطالب في رفيق، عشان فصولك من موادك والغلطة من دفترك والشجرة باسمك."
			_start_btn.text = "سجّل دخولك في رفيق"
			_publish_qa_state()
			return
		if status != 200:
			_objective_label.text = "حصلت مشكلة في الاتصال… جرّب تاني كمان شوية"
			_start_body.text = "مش قادرين نوصل لرفيق دلوقتي. اتأكد من النت وجرّب تاني."
			_publish_qa_state()
			return
		_student_name = str(body.get("student", {}).get("name", ""))
		_apply_family(body)
		_xp_total = int(body.get("xpTotal", 0))
		_trees = body.get("trees", []) if not _demo_mode else []
		var raw_subjects: Variant = body.get("subjects", [])
		if typeof(raw_subjects) == TYPE_ARRAY and not (raw_subjects as Array).is_empty():
			_subjects = raw_subjects
			_wing.build_wing(_subjects)
		else:
			_subjects = ApiClient.DEMO_SUBJECTS.duplicate(true)
			_wing.build_wing(_subjects)
		var mission: Variant = body.get("mission", null)
		_mission = mission if typeof(mission) == TYPE_DICTIONARY else {}
		_render_trees(false)
		_refresh_objective()
		_publish_qa_state())


func _refresh_objective() -> void:
	if _demo_mode:
		_status_label.text = "%s • وضع تجريبي (%d فصول — بدون حفظ XP أو أشجار)" % [_student_name, _wing.classrooms.size()]
	else:
		_status_label.text = "%s • XP: %d • أشجارك: %d • فصولك: %d" % [_student_name, _xp_total, _trees.size(), _wing.classrooms.size()]

	if _current_classroom_idx >= 0:
		var cname := _wing.get_classroom_name(_current_classroom_idx)
		_objective_label.text = "فصل %s — كلّم المعلم لسؤال من مادة الفصل" % cname
	elif _in_wing:
		_objective_label.text = "جناح الفصول — ادخل أي فصل واسأل معلمه في مادته"
	elif not _mission.is_empty():
		var subject := str(_mission.get("subjectName", ""))
		var m_hint := (" (" + subject + ")") if subject != "" else ""
		_objective_label.text = "أستاذ كريم: مهمة الشجرة%s • الفصول: سؤال لكل مادة" % m_hint
	else:
		_objective_label.text = "دفتر أخطائك نضيف! ادخل أي فصل لسؤال من المادة"


func _on_start_pressed() -> void:
	_audio.unlock()
	_audio.play_click()
	if _login_required:
		_open_url("/login")
		return
	_started = true
	_start_overlay.visible = false
	_player.set_attract_mode(false)
	_player.orbit_yaw = 0.0
	_player.orbit_pitch = -0.22
	_player.snap_camera()
	_player.input_enabled = true
	_show_toast("أهلاً يا %s! كلّم أستاذ كريم لمهمة الشجرة، أو ادخل أي فصل لسؤال من مادته" % (_student_name if _student_name != "" else "بطل"))
	_publish_qa_state()


func _return_to_courtyard() -> void:
	if _aim_active or _panel_open:
		_close_mission()
	_audio.play_click()
	_player.position = Vector3(0.0, 0.05, 4.8)
	_player.velocity = Vector3.ZERO
	_player.orbit_yaw = 0.0
	_player.orbit_pitch = -0.22
	_player.set_facing_yaw(PI)
	_player.set_camera_zone("courtyard")
	_player.snap_camera()
	_current_classroom_idx = -1
	_current_classroom_subject_id = ""
	_current_classroom_subject_name = ""
	_in_wing = false
	_courtyard_btn.visible = false
	_refresh_objective()
	_show_toast("رجعت للساحة المشمسة!")
	_publish_qa_state()


# ------------------------------------------------------------------ interaction: classroom subject vs guide mission

func _find_interact_target() -> Dictionary:
	var p := _player.global_position
	# Inside a classroom: ALWAYS prioritize THIS classroom's teacher & subject
	if _current_classroom_idx >= 0:
		var info := _wing.find_nearest_teacher_info(p, 4.2)
		if not info.is_empty():
			var use_idx := _current_classroom_idx
			var c_info := _wing.get_classroom_info(use_idx)
			var c_teacher: TeacherNPC = c_info.get("teacher", info["teacher"])
			if is_instance_valid(c_teacher) and Vector2(c_teacher.global_position.x - p.x, c_teacher.global_position.z - p.z).length() <= 4.4:
				return {
					"kind": "room_teacher",
					"teacher": c_teacher,
					"room_idx": use_idx,
					"subject_id": _wing.get_classroom_subject_id(use_idx),
					"subject_name": _wing.get_classroom_name(use_idx),
				}
	# Courtyard guide teacher (أستاذ كريم) owns the mistake-notebook tree mission ONLY
	if _guide_teacher and p.distance_to(_guide_teacher.global_position) < 3.8:
		return { "kind": "guide", "teacher": _guide_teacher }
	# Nearest classroom teacher if standing right at threshold
	var near_info := _wing.find_nearest_teacher_info(p, 3.8)
	if not near_info.is_empty():
		return {
			"kind": "room_teacher",
			"teacher": near_info["teacher"],
			"room_idx": int(near_info["room_idx"]),
			"subject_id": str(near_info["subject_id"]),
			"subject_name": str(near_info["subject_name"]),
		}
	return {}


func _try_interact() -> void:
	if not _started or _aim_active or _panel_open or _submitting or _fetching_question:
		return
	var target := _find_interact_target()
	if target.is_empty():
		return
	_audio.unlock()

	var kind := str(target.get("kind", ""))
	if kind == "guide":
		# Courtyard guide teacher -> Mistake-notebook tree mission ONLY
		if _mission.is_empty():
			_audio.play_correct()
			_player.celebrate()
			_show_toast("برافو! دفتر أخطائك نضيف — ادخل أي فصل وكلّم معلمه لسؤال من المادة")
			return
		var q: Dictionary = _mission.get("question", {})
		var opts: Array = q.get("options", [])
		if str(q.get("prompt", "")).strip_edges() == "" or opts.size() < 2:
			_show_toast("لا توجد مهمة نشطة الآن في دفتر الأخطاء", 3.6, true)
			return
		var subj_name := str(_mission.get("subjectName", ""))
		var subj_id := str(_mission.get("subjectId", ""))
		var room_idx := _wing.find_classroom_for_subject(subj_name, subj_id)
		_start_star_blaster_session("mission", room_idx, q, subj_id, subj_name, int(_mission.get("pendingPoints", 0)))
		return

	if kind == "room_teacher":
		# Classroom teacher -> Question from THAT classroom subject ONLY (NEVER substitute another subject or mistake mission!)
		var room_idx := _current_classroom_idx if _current_classroom_idx >= 0 else int(target.get("room_idx", -1))
		var subj_id := _wing.get_classroom_subject_id(room_idx)
		if subj_id == "":
			subj_id = str(target.get("subject_id", ""))
		var subj_name := _wing.get_classroom_name(room_idx)
		if subj_name == "":
			subj_name = str(target.get("subject_name", ""))
		_fetch_and_start_classroom_question(room_idx, subj_id, subj_name)


func _fetch_and_start_classroom_question(room_idx: int, subject_id: String, subject_name: String, keep_panel_mode: bool = false) -> void:
	if _fetching_question:
		return
	var clean_id := subject_id.strip_edges()
	if clean_id == "":
		_last_result = "no_questions"
		_show_toast("لا توجد أسئلة متاحة في هذه المادة بعد", 4.5, true)
		_publish_qa_state()
		return
	_fetching_question = true
	_show_toast("بنحضّر سؤال من %s…" % (subject_name if subject_name != "" else "المادة"), 2.0, false)
	_api.fetch_question(clean_id, func(status: int, body: Dictionary) -> void:
		_fetching_question = false
		if status == 401 or bool(body.get("loginRequired", false)):
			_close_mission()
			_show_toast("سجّل دخولك في رفيق الأول", 4.2, true)
			_publish_qa_state()
			return
		if status == 404:
			if _aim_active or _panel_open:
				_close_mission()
			_last_result = "no_questions"
			var no_q_msg := str(body.get("error", "لا توجد أسئلة متاحة في هذه المادة بعد"))
			_show_toast(no_q_msg, 4.8, true)
			_publish_qa_state()
			return
		if status != 200:
			if _aim_active or _panel_open:
				_close_mission()
			_last_result = "error"
			var err_msg := str(body.get("error", "تعذّر تحميل سؤال من هذه المادة… حاول تاني"))
			_show_toast(err_msg, 4.2, true)
			_publish_qa_state()
			return
		var q: Dictionary = body.get("question", {}) if typeof(body.get("question")) == TYPE_DICTIONARY else {}
		var subj_obj: Dictionary = body.get("subject", {}) if typeof(body.get("subject")) == TYPE_DICTIONARY else {}
		var returned_id := str(subj_obj.get("id", "")).strip_edges()
		if returned_id != "" and returned_id != clean_id:
			# Guard against any subject mismatch — never silently substitute another subject
			if _aim_active or _panel_open:
				_close_mission()
			_last_result = "no_questions"
			_show_toast("لا توجد أسئلة متاحة في هذه المادة بعد", 4.8, true)
			_publish_qa_state()
			return
		var opts: Array = q.get("options", []) if typeof(q.get("options")) == TYPE_ARRAY else []
		if str(q.get("questionId", "")) == "" or str(q.get("prompt", "")).strip_edges() == "" or opts.size() < 2:
			if _aim_active or _panel_open:
				_close_mission()
			_last_result = "no_questions"
			_show_toast("لا توجد أسئلة متاحة في هذه المادة بعد", 4.8, true)
			_publish_qa_state()
			return
		var resolved_name := subject_name if subject_name != "" else str(subj_obj.get("name", ""))
		_toast_panel.visible = false
		_toast_time = 0.0
		_start_star_blaster_session("classroom", room_idx, q, clean_id, resolved_name, 0, keep_panel_mode)
	)


func _fetch_another_classroom_question() -> void:
	if _active_mode != "classroom" or _active_subject_id == "" or _fetching_question or _submitting:
		return
	var keep_panel := _panel_open
	_audio.play_click()
	_fetch_and_start_classroom_question(_active_room_idx, _active_subject_id, _active_subject_name, keep_panel)


func _start_star_blaster_session(
	mode: String,
	room_idx: int,
	question: Dictionary,
	subject_id: String,
	subject_name: String,
	pending_points: int = 0,
	open_touch_panel: bool = false
) -> void:
	var safe_idx := clampi(room_idx, 0, maxi(0, _wing.classrooms.size() - 1))
	_wing.ensure_classroom_built(safe_idx)
	_wing.set_room_lights_forced(safe_idx, true)
	if safe_idx >= 0 and safe_idx < _wing.classrooms.size():
		var c: Dictionary = _wing.classrooms[safe_idx]
		var t: TeacherNPC = c["teacher"]
		if is_instance_valid(t):
			t.set_labels_visible(false)

	var options: Array = question.get("options", [])
	_active_mode = mode
	_active_question = question
	_active_subject_id = subject_id
	_active_subject_name = subject_name
	_active_room_idx = safe_idx
	_active_pending_points = pending_points
	_last_tree_created = false

	_active_aim_anchor = _wing.get_classroom_aim_anchor(safe_idx)
	_aim_active = true
	_aim_locked = false
	_graded_for_question = false
	_submitting = false
	_panel_open = false
	_fire_cooldown = 0.0
	_tab_target_idx = -1
	_last_tap_target_idx = -1
	_pending_feedback = {}
	_feedback_delay_timer = 0.0
	_last_result = "none"

	_player.input_enabled = false
	_player.virtual_move = Vector2.ZERO
	_player.enter_aim_mode(_active_aim_anchor)
	_aim.spawn_targets(_active_aim_anchor, options, _player.is_portrait())

	var title_suffix := (" — " + subject_name) if subject_name != "" else ""
	if mode == "classroom":
		if _demo_mode:
			_aim_title_label.text = "سؤال تجريبي — فصل %s (بدون حفظ XP)" % subject_name
		else:
			_aim_title_label.text = "فصل %s — سؤال المادة (+XP)" % subject_name
	else:
		if _demo_mode:
			_aim_title_label.text = "مهمة الشجرة (تجريبي — بدون XP أو شجرة)" + title_suffix
		elif pending_points > 0:
			_aim_title_label.text = "مهمة الشجرة (دفتر الأخطاء)%s • +%d نقط + XP" % [title_suffix, pending_points]
		else:
			_aim_title_label.text = "مهمة الشجرة (دفتر الأخطاء)" + title_suffix
	_aim_prompt_label.text = str(question.get("prompt", ""))

	_aim_feedback_panel.visible = false
	_aim_feedback_next_btn.visible = false
	_aim_fire_btn.disabled = false
	_aim_fire_btn.visible = true
	_aim_touch_btn.visible = true
	_aim_crosshair_ctrl.visible = true
	_aim_layer.visible = true
	if _hud_main_root:
		_hud_main_root.visible = false
	_mission_panel.visible = false

	var sz := get_viewport().get_visible_rect().size
	_crosshair_pos = Vector2(sz.x * 0.5, sz.y * 0.48)
	_crosshair_locked = false
	_aim_crosshair_ctrl.queue_redraw()
	_audio.play_click()

	if open_touch_panel:
		_open_touch_choice_fallback()
	else:
		_publish_qa_state()


func _open_touch_choice_fallback() -> void:
	if not _aim_active or _graded_for_question or _submitting:
		return
	_panel_open = true
	_aim_crosshair_ctrl.visible = false
	_aim_layer.visible = false
	var subject := _active_subject_name
	if _active_mode == "classroom":
		_mission_title.text = ("سؤال تجريبي — فصل %s" % subject) if _demo_mode else ("فصل %s — اختيار باللمس" % subject)
		_feedback_label.text = "سؤال تجريبي — لا تُحفظ نقاط XP" if _demo_mode else "اختر الإجابة الصحيحة من مادة %s" % subject
	else:
		_mission_title.text = "مهمة الشجرة" + ((" — " + subject) if subject != "" else "")
		if _demo_mode:
			_feedback_label.text = "سؤال تجريبي — لا تُحفظ نقاط XP أو شجرة"
		elif _active_pending_points > 0:
			_feedback_label.text = "صلّحها وترجع لك %d نقط + XP وتزرع شجرتك" % _active_pending_points
		else:
			_feedback_label.text = "صلّحها وازرع شجرتك باسمك"
	_mission_prompt.text = str(_active_question.get("prompt", ""))
	_mission_back_aim_btn.visible = true
	_mission_next_btn.visible = false
	_mission_close_btn.text = "إغلاق"
	for child in _options_box.get_children():
		child.queue_free()
	var options: Array = _active_question.get("options", [])
	for opt in options:
		var choice := str(opt)
		var btn := _hud_button(choice, Color(0.93, 0.96, 0.95), INK, 20, 14, 8, 46)
		btn.pressed.connect(func() -> void: _submit_choice(choice, _aim.find_target_index_by_text(choice)))
		_options_box.add_child(btn)
	_mission_panel.visible = true
	_audio.play_click()
	_publish_qa_state()


func _close_mission() -> void:
	var was_mission_tree := (_active_mode == "mission" and _last_result == "correct" and _last_tree_created and not _demo_mode)
	_panel_open = false
	_mission_panel.visible = false
	_aim_feedback_panel.visible = false
	_aim_feedback_next_btn.visible = false
	_mission_next_btn.visible = false
	if _aim_active:
		_aim_active = false
		_aim_locked = false
		_submitting = false
		_feedback_delay_timer = 0.0
		_pending_feedback = {}
		_aim.clear_all()
		_aim_layer.visible = false
		for t in _wing.teachers:
			if is_instance_valid(t):
				t.set_labels_visible(true)
		_player.exit_aim_mode()
	_active_mode = ""
	_active_question = {}
	_active_subject_id = ""
	_active_subject_name = ""
	_active_room_idx = -1
	_active_pending_points = 0
	_last_tree_created = false
	if _hud_main_root:
		_hud_main_root.visible = true
	if _started:
		_player.input_enabled = true
	if was_mission_tree:
		_show_toast("شجرتك الجديدة جاهزة في «حديقة أشجاري» على يسار الساحة!")
	_refresh_objective()
	_publish_qa_state()


func _clamp_crosshair(pos: Vector2) -> Vector2:
	var sz := get_viewport().get_visible_rect().size
	return Vector2(
		clampf(pos.x, 32.0, maxf(32.0, sz.x - 32.0)),
		clampf(pos.y, 96.0, maxf(96.0, sz.y - 44.0))
	)


func _cycle_tab_target() -> void:
	var count := _aim.get_target_count()
	if count <= 0 or _aim_locked or _graded_for_question:
		return
	_tab_target_idx = (_tab_target_idx + 1) % count
	var pt := _aim.get_target_screen_pos(_player.get_camera(), _tab_target_idx)
	if pt != Vector2.ZERO:
		_crosshair_pos = _clamp_crosshair(pt)
		_crosshair_locked = true
		_aim_crosshair_ctrl.queue_redraw()


func _on_aim_hovered_changed(idx: int) -> void:
	if _aim_active and idx >= 0 and not _aim_locked and not _graded_for_question:
		_audio.play_aim_tick()


func _on_aim_playfield_input(event: InputEvent) -> void:
	if not _aim_active or _aim_locked or _graded_for_question or _panel_open or _aim_feedback_panel.visible:
		return
	if event is InputEventMouseMotion:
		var mm := event as InputEventMouseMotion
		_crosshair_pos = _clamp_crosshair(mm.position)
	elif event is InputEventMouseButton:
		var mb := event as InputEventMouseButton
		if mb.pressed and mb.button_index == MOUSE_BUTTON_LEFT:
			_crosshair_pos = _clamp_crosshair(mb.position)
			_try_fire_star_blaster()
	elif event is InputEventScreenDrag:
		var sd := event as InputEventScreenDrag
		_crosshair_pos = _clamp_crosshair(sd.position)
	elif event is InputEventScreenTouch:
		var st := event as InputEventScreenTouch
		if st.pressed:
			_crosshair_pos = _clamp_crosshair(st.position)
			var hit_idx := _aim.pick_target_at_screen(_player.get_camera(), _crosshair_pos)
			var now_ms := Time.get_ticks_msec()
			if hit_idx >= 0:
				var snap := _aim.get_target_screen_pos(_player.get_camera(), hit_idx)
				if snap != Vector2.ZERO:
					_crosshair_pos = _clamp_crosshair(snap)
				if hit_idx == _last_tap_target_idx and (now_ms - _last_tap_time_ms) <= 420:
					_last_tap_target_idx = -1
					_try_fire_star_blaster()
				else:
					_last_tap_target_idx = hit_idx
					_last_tap_time_ms = now_ms
					_audio.play_aim_tick()
			else:
				_last_tap_target_idx = -1


func _try_fire_star_blaster() -> void:
	if not _aim_active or _aim_locked or _graded_for_question or _submitting or _panel_open or _aim_feedback_panel.visible:
		return
	if _fire_cooldown > 0.0:
		return
	_fire_cooldown = FIRE_COOLDOWN_SEC
	_crosshair_fire_pulse = 1.0
	_audio.play_zap()

	var cam := _player.get_camera()
	var muzzle := _player.get_blaster_muzzle_world_pos()
	var res := _aim.fire_shot(muzzle, cam, _crosshair_pos)
	_player.set_aim_world_point(res["aim_point"])
	_player.trigger_blaster_recoil(0.06)

	if bool(res["will_hit_target"]):
		_aim_locked = true
		_aim_fire_btn.disabled = true
		_aim_crosshair_ctrl.visible = false


func _on_aim_projectile_missed(_world_pos: Vector3) -> void:
	_audio.play_poof()


func _on_aim_projectile_arrived(target_idx: int, option_text: String) -> void:
	_audio.play_star_hit()
	_submit_choice(option_text, target_idx)


func _submit_choice(choice: String, hit_idx: int = -1) -> void:
	if _submitting or _graded_for_question:
		return
	var qid := str(_active_question.get("questionId", ""))
	if qid == "":
		return
	_submitting = true
	_aim_locked = true
	_last_result = "submitting"
	var mode_snapshot := _active_mode
	if _panel_open:
		for child in _options_box.get_children():
			(child as Button).disabled = true
		_feedback_label.text = "بنصحّح إجابتك…"

	var on_graded := func(status: int, body: Dictionary) -> void:
		_submitting = false
		if status != 200:
			_last_result = "error"
			_aim_locked = false
			_aim_fire_btn.disabled = false
			_aim_crosshair_ctrl.visible = _aim_active and not _panel_open
			var err_msg := str(body.get("error", "حصلت مشكلة في الاتصال… حاول تاني"))
			if _panel_open:
				_feedback_label.text = err_msg
				for child in _options_box.get_children():
					(child as Button).disabled = false
			else:
				_show_toast(err_msg, 4.0, true)
			_publish_qa_state()
			return

		_graded_for_question = true
		var correct := bool(body.get("correct", false))
		var correct_ans := str(body.get("correctAnswer", ""))
		var explanation := str(body.get("explanation", ""))
		var is_demo := _demo_mode or bool(body.get("demo", false))

		if not is_demo:
			_xp_total = int(body.get("xpTotal", _xp_total))
			if mode_snapshot == "mission":
				var trees: Variant = body.get("trees", null)
				if typeof(trees) == TYPE_ARRAY:
					_trees = trees

		var title_txt := ""
		var body_txt := ""
		var action_txt := "إغلاق"
		var show_another_btn := (mode_snapshot == "classroom")

		if correct:
			_last_result = "correct"
			_audio.play_celebration()
			_player.celebrate()
			if hit_idx >= 0 and _aim_active:
				_aim.show_correct_reaction(hit_idx)
			if mode_snapshot == "classroom":
				if is_demo:
					title_txt = "أحسنت! إجابة صحيحة (تجريبي)"
					body_txt = "وضع تجريبي — لا تُحفظ نقاط XP.\n" + explanation
				else:
					var xp_c := int(body.get("xpEarned", 0))
					var xp_txt := (" • +%d XP" % xp_c) if xp_c > 0 else ""
					title_txt = "أحسنت! إجابة صحيحة%s" % xp_txt
					body_txt = explanation if explanation != "" else "ممتاز في %s!" % _active_subject_name
				action_txt = "إغلاق"
			else:
				if is_demo:
					title_txt = "أحسنت! إجابة صحيحة"
					body_txt = "وضع تجريبي — الإجابة لا تحفظ نقاط XP أو شجرة.\n" + explanation
					action_txt = "ارجع للاستكشاف"
					_mission = {}
				else:
					_last_tree_created = bool(body.get("treeCreated", true))
					_render_trees(true)
					_burst(_player.global_position + Vector3(0.0, 2.0, 0.0))
					var xp := int(body.get("xpEarned", 0))
					var recovered := int(body.get("recoveredPoints", 0))
					var reward := ""
					if xp > 0:
						reward += " +%d XP" % xp
					if recovered > 0:
						reward += " ورجعت لك %d نقط" % recovered
					title_txt = "أحسنت! زرعت شجرتك!"
					body_txt = "انزرعت شجرة باسمك في حديقة أشجارك%s\n%s" % [reward, explanation]
					action_txt = "شوف شجرتك"
					var next_mission: Variant = body.get("nextMission", null)
					_mission = next_mission if typeof(next_mission) == TYPE_DICTIONARY else {}
		else:
			_last_result = "wrong"
			_audio.play_splash()
			if _aim_active:
				_aim.show_wrong_reaction(hit_idx, correct_ans)
			title_txt = "محاولة جميلة!"
			body_txt = "الإجابة الصح: %s\n%s" % [correct_ans, explanation]
			action_txt = "إغلاق" if mode_snapshot == "classroom" else "حاول تاني"

		if _panel_open:
			_feedback_label.text = title_txt + "\n" + body_txt
			_mission_back_aim_btn.visible = false
			_mission_next_btn.visible = show_another_btn
			_mission_close_btn.text = action_txt
		else:
			_pending_feedback = {
				"title": title_txt,
				"body": body_txt,
				"action": action_txt,
				"correct": correct,
				"show_another": show_another_btn,
			}
			_feedback_delay_timer = 0.65
			_aim_fire_btn.visible = false
			_aim_touch_btn.visible = false

		_refresh_objective()
		_publish_qa_state()

	if mode_snapshot == "classroom":
		_api.submit_answer(qid, choice, on_graded)
	else:
		_api.submit_golden_answer(qid, choice, on_graded)


# ------------------------------------------------------------------ input & loop

func _unhandled_input(event: InputEvent) -> void:
	if not _started:
		return

	if _aim_active:
		if event is InputEventKey:
			var ek := event as InputEventKey
			if ek.pressed and not ek.echo:
				if ek.physical_keycode == KEY_ESCAPE:
					_close_mission()
					get_viewport().set_input_as_handled()
				elif not _panel_open and not _aim_feedback_panel.visible:
					if ek.physical_keycode == KEY_TAB:
						_cycle_tab_target()
						get_viewport().set_input_as_handled()
					elif ek.physical_keycode == KEY_SPACE or ek.physical_keycode == KEY_ENTER or ek.physical_keycode == KEY_KP_ENTER:
						_try_fire_star_blaster()
						get_viewport().set_input_as_handled()
		return

	if _panel_open:
		return

	if event is InputEventKey:
		var key := event as InputEventKey
		if key.pressed and not key.echo and (key.keycode == KEY_E or key.physical_keycode == KEY_E or key.keycode == KEY_ENTER):
			_try_interact()
	elif event is InputEventScreenTouch:
		var touch := event as InputEventScreenTouch
		var vp := get_viewport().get_visible_rect().size
		if touch.pressed:
			if touch.position.x < vp.x * 0.45 and touch.position.y > vp.y * 0.45 and _joy_touch_id == -1:
				_joy_touch_id = touch.index
				_joy_origin = touch.position
			elif _cam_touch_id == -1:
				_cam_touch_id = touch.index
		else:
			if touch.index == _joy_touch_id:
				_joy_touch_id = -1
				_player.virtual_move = Vector2.ZERO
				_reset_joy_knob()
			if touch.index == _cam_touch_id:
				_cam_touch_id = -1
	elif event is InputEventScreenDrag:
		var drag := event as InputEventScreenDrag
		if drag.index == _joy_touch_id:
			var vp_sz := get_viewport().get_visible_rect().size
			var is_port := vp_sz.y > vp_sz.x
			var max_r := 74.0 if is_port else 48.0
			var delta := drag.position - _joy_origin
			if delta.length() > max_r:
				delta = delta.normalized() * max_r
			_player.virtual_move = delta / max_r
			if is_port:
				_joy_knob.offset_left = 99.0 + delta.x
				_joy_knob.offset_right = 179.0 + delta.x
				_joy_knob.offset_top = -205.0 + delta.y
				_joy_knob.offset_bottom = -125.0 + delta.y
			else:
				_joy_knob.offset_left = 56.0 + delta.x
				_joy_knob.offset_right = 104.0 + delta.x
				_joy_knob.offset_top = -110.0 + delta.y
				_joy_knob.offset_bottom = -62.0 + delta.y
		elif drag.index == _cam_touch_id:
			_player.add_orbit_delta(drag.relative.x, drag.relative.y)


func _reset_joy_knob() -> void:
	var vp_sz := get_viewport().get_visible_rect().size
	if vp_sz.y > vp_sz.x:
		_joy_knob.offset_left = 99.0
		_joy_knob.offset_right = 179.0
		_joy_knob.offset_top = -205.0
		_joy_knob.offset_bottom = -125.0
	else:
		_joy_knob.offset_left = 56.0
		_joy_knob.offset_right = 104.0
		_joy_knob.offset_top = -110.0
		_joy_knob.offset_bottom = -62.0


func _process(delta: float) -> void:
	_time += delta

	# Gentle environmental motion (zero allocations)
	if _flag_cloth:
		_flag_cloth.rotation.y = sin(_time * 2.8) * 0.14
		_flag_cloth.rotation.z = sin(_time * 4.2) * 0.03
	for ci in range(_clouds.size()):
		var cl := _clouds[ci]
		cl.position.x += delta * (0.28 + float(ci % 3) * 0.08)
		if cl.position.x > 38.0:
			cl.position.x = -38.0

	if _toast_time > 0.0:
		_toast_time -= delta
		if _toast_time <= 0.0:
			_toast_label.text = ""
			if _toast_panel:
				_toast_panel.visible = false

	if _player:
		var p_pos := _player.global_position
		_update_courtyard_npcs(p_pos, delta)
		_wing.update_wing(p_pos, delta, _started)

		if _aim_active:
			_update_aim_loop(delta)
		else:
			# Track courtyard vs corridor vs inside classroom + smooth camera zone pull-in
			var next_in_wing := p_pos.z < GoldenClassroomBuilder.FACADE_Z - 0.15
			var next_room := _wing.get_classroom_index_at(p_pos)
			var cam_zone := "classroom" if next_room >= 0 else ("corridor" if next_in_wing else "courtyard")
			if not _editor_open:
				_player.set_camera_zone(cam_zone)
			if next_room != _current_classroom_idx or next_in_wing != _in_wing:
				_current_classroom_idx = next_room
				_current_classroom_subject_id = _wing.get_classroom_subject_id(next_room) if next_room >= 0 else ""
				_current_classroom_subject_name = _wing.get_classroom_name(next_room) if next_room >= 0 else ""
				_in_wing = next_in_wing
				_courtyard_btn.visible = _started and (_current_classroom_idx >= 0 or _in_wing)
				_refresh_objective()

			# Update interact button only when target changes
			if _started and not _panel_open and not _fetching_question and not _editor_open:
				var target := _find_interact_target()
				var key := ""
				if not target.is_empty():
					var t: TeacherNPC = target["teacher"]
					var kind := str(target["kind"])
					var subj_id := str(target.get("subject_id", ""))
					key = kind + ":" + subj_id + ":" + t.teacher_name + ":" + ("1" if not _mission.is_empty() else "0")
					if key != _last_interact_key:
						_last_interact_key = key
						if kind == "guide":
							_interact_btn.text = "مهمة الشجرة (دفتر الأخطاء)" if not _mission.is_empty() else "كلّم أستاذ كريم"
						else:
							var sname := str(target.get("subject_name", ""))
							_interact_btn.text = ("سؤال من " + sname) if sname != "" else ("كلّم " + t.teacher_name)
					_interact_btn.visible = true
				else:
					_last_interact_key = ""
					_interact_btn.visible = false
			else:
				_interact_btn.visible = false

	# Throttled FPS HUD label (4 Hz, zero churn)
	_fps_timer += delta
	if _fps_timer >= 0.25:
		_fps_timer = 0.0
		var q_idx := _settings.quality if _settings else 1
		_fps_label.text = "FPS %d • %s" % [Engine.get_frames_per_second(), QUALITY_LABELS[q_idx]]

	_qa_timer += delta
	if _qa_timer >= 0.5:
		_qa_timer = 0.0
		_publish_qa_state()


func _update_aim_loop(delta: float) -> void:
	if _fire_cooldown > 0.0:
		_fire_cooldown = maxf(0.0, _fire_cooldown - delta)
	if _crosshair_fire_pulse > 0.0:
		_crosshair_fire_pulse = maxf(0.0, _crosshair_fire_pulse - delta * 4.5)

	if _feedback_delay_timer > 0.0:
		_feedback_delay_timer -= delta
		if _feedback_delay_timer <= 0.0 and not _pending_feedback.is_empty():
			var fb := _pending_feedback
			_pending_feedback = {}
			_player.set_aim_feedback_pose(true)
			_aim_feedback_title.text = str(fb["title"])
			_aim_feedback_title.add_theme_color_override("font_color", TEAL_DARK if bool(fb["correct"]) else Color(0.75, 0.34, 0.20))
			_aim_feedback_body.text = str(fb["body"])
			_aim_feedback_next_btn.visible = bool(fb.get("show_another", false))
			_aim_feedback_action_btn.text = str(fb["action"])
			_aim_feedback_panel.visible = true

	var can_aim := not _aim_locked and not _graded_for_question and not _panel_open and not _aim_feedback_panel.visible
	if can_aim:
		var kx := 0.0
		var ky := 0.0
		if Input.is_action_pressed(&"move_right") or Input.is_physical_key_pressed(KEY_D) or Input.is_physical_key_pressed(KEY_RIGHT):
			kx += 1.0
		if Input.is_action_pressed(&"move_left") or Input.is_physical_key_pressed(KEY_A) or Input.is_physical_key_pressed(KEY_LEFT):
			kx -= 1.0
		if Input.is_action_pressed(&"move_back") or Input.is_physical_key_pressed(KEY_S) or Input.is_physical_key_pressed(KEY_DOWN):
			ky += 1.0
		if Input.is_action_pressed(&"move_forward") or Input.is_physical_key_pressed(KEY_W) or Input.is_physical_key_pressed(KEY_UP):
			ky -= 1.0
		if kx != 0.0 or ky != 0.0:
			var mv := Vector2(kx, ky).normalized()
			_crosshair_pos = _clamp_crosshair(_crosshair_pos + mv * KEYBOARD_AIM_SPEED * delta)

	var cam := _player.get_camera()
	_aim.update_aim(cam, _crosshair_pos, delta, can_aim)
	_crosshair_locked = _aim.get_hovered_index() >= 0 and can_aim
	if _aim_crosshair_ctrl.visible:
		_aim_crosshair_ctrl.queue_redraw()
	if cam != null:
		_player.set_aim_world_point(_aim.get_aim_world_point(cam, _crosshair_pos))


func _publish_qa_state() -> void:
	if not OS.has_feature("web"):
		return
	var cam := _player.get_camera() if _player else null
	var rooms_meta: Array = []
	if _wing:
		for c in _wing.classrooms:
			rooms_meta.append({ "id": str(c["id"]), "name": str(c["name"]), "cx": float(c["cx"]) })
	var state := {
		"ready": _loaded,
		"started": _started,
		"demoMode": _demo_mode,
		"student": _student_name,
		"subjectsCount": _wing.classrooms.size() if _wing else 0,
		"builtClassrooms": _wing.get_built_classroom_count() if _wing else 0,
		"inWing": _in_wing,
		"inClassroom": _current_classroom_idx >= 0,
		"currentSubjectId": _current_classroom_subject_id,
		"currentSubject": _current_classroom_subject_name,
		"trees": _trees.size(),
		"treeNodes": _tree_nodes.size(),
		"npcCount": _courtyard_npcs.size() + _student_npcs.size() + (_wing.teachers.size() if _wing else 0),
		"siblings": _student_npcs.map(func(e: Dictionary) -> String: return str((e["node"] as StudentNPC).student_name)),
		"playerGender": _player.student_gender if _player else "",
		"playerAgeBand": _player.student_age_band if _player else "",
		"playerAppearance": _player.student_appearance if _player else {},
		"editorOpen": _editor_open,
		"missionQuestionId": str(_mission.get("question", {}).get("questionId", "")) if not _mission.is_empty() else "",
		"activeMode": _active_mode,
		"activeSubjectId": _active_subject_id,
		"activeSubjectName": _active_subject_name,
		"activeQuestionId": str(_active_question.get("questionId", "")),
		"activePrompt": str(_active_question.get("prompt", "")),
		"aimActive": _aim_active,
		"panelOpen": _panel_open,
		"lastResult": _last_result,
		"lastToast": _last_toast_text,
		"loginRequired": _login_required,
		"fps": Engine.get_frames_per_second(),
		"quality": _settings.quality if _settings else -1,
		"classrooms": rooms_meta,
		"player": {
			"x": _player.global_position.x if _player else 0.0,
			"z": _player.global_position.z if _player else 0.0,
		},
		"camera": {
			"x": cam.global_position.x if cam else 0.0,
			"y": cam.global_position.y if cam else 0.0,
			"z": cam.global_position.z if cam else 0.0,
		},
	}
	JavaScriptBridge.eval("window.__rafiqGoldenState = %s;" % JSON.stringify(state), true)
