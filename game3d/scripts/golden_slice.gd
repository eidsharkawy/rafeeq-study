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
## - Animated student (walk/run/idle/celebrate), 5 lively courtyard NPCs (roaming/waving)
##   + 1 Teacher NPC per classroom
## - Mistake-notebook mission using 3D Star Blaster aiming (StarBlasterAim) + 2D touch-choice
##   alternative; server-only grading/XP/tree persistence; demo mode clearly labelled with
##   zero XP/tree claims. Zero external assets (procedural only + bundled Cairo OFL font).

const TEAL := Color(0.075, 0.42, 0.37)
const TEAL_DARK := Color(0.045, 0.28, 0.25)
const GOLD := Color(0.95, 0.72, 0.06)
const CREAM := Color(0.96, 0.89, 0.75)
const SAND := Color(0.83, 0.70, 0.50)
const TERRA := Color(0.84, 0.41, 0.27)
const GRASS := Color(0.24, 0.60, 0.29)
const GRASS_DARK := Color(0.15, 0.46, 0.22)
const WOOD := Color(0.62, 0.42, 0.24)
const INK := Color(0.10, 0.13, 0.15)
const WATER := Color(0.18, 0.76, 0.86)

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
var _in_wing: bool = false
var _last_interact_key: String = ""
var _last_result: String = "none"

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
var _objective_label: Label
var _status_label: Label
var _demo_badge: PanelContainer
var _fps_label: Label
var _quality_btn: Button
var _mute_btn: Button
var _courtyard_btn: Button
var _interact_btn: Button
var _run_btn: Button
var _start_overlay: PanelContainer
var _start_title: Label
var _start_body: Label
var _start_btn: Button
var _mission_panel: PanelContainer
var _mission_title: Label
var _mission_prompt: Label
var _options_box: VBoxContainer
var _feedback_label: Label
var _mission_close_btn: Button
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
var _aim_feedback_action_btn: Button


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
	_player.set_in_yard(true)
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
	sky_mat.sky_top_color = Color(0.16, 0.47, 0.88)
	sky_mat.sky_horizon_color = Color(0.76, 0.90, 0.99)
	sky_mat.sky_curve = 0.15
	sky_mat.ground_bottom_color = Color(0.36, 0.33, 0.26)
	sky_mat.ground_horizon_color = Color(0.88, 0.85, 0.74)
	sky_mat.sun_angle_max = 18.0
	sky_mat.sun_curve = 0.09
	sky.sky_material = sky_mat
	_env.sky = sky
	_env.background_mode = Environment.BG_SKY
	_env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	_env.ambient_light_sky_contribution = 0.86
	_env.ambient_light_energy = 0.50
	_env.reflected_light_source = Environment.REFLECTION_SOURCE_SKY

	# HDR-feel ACES tonemapping + color grading (GL Compatibility Web-safe; SSAO/SSIL skipped)
	_env.tonemap_mode = Environment.TONE_MAPPER_ACES
	_env.tonemap_exposure = 0.92
	_env.tonemap_white = 4.0
	_env.adjustment_enabled = true
	_env.adjustment_brightness = 1.02
	_env.adjustment_contrast = 1.08
	_env.adjustment_saturation = 1.15

	# Soft Bloom/Glow (enabled on Medium/High only in _apply_env_quality)
	_env.glow_enabled = true
	_env.glow_hdr_threshold = 0.95
	_env.glow_hdr_scale = 1.55
	_env.glow_intensity = 0.42
	_env.glow_strength = 0.88
	_env.glow_bloom = 0.09
	_env.glow_blend_mode = Environment.GLOW_BLEND_MODE_SOFTLIGHT

	# Atmospheric depth fog (enabled on Medium/High only)
	_env.fog_enabled = true
	_env.fog_mode = Environment.FOG_MODE_EXPONENTIAL
	_env.fog_light_color = Color(0.80, 0.89, 0.97)
	_env.fog_sun_scatter = 0.25
	_env.fog_density = 0.0042
	_env.fog_aerial_perspective = 0.32

	we.environment = _env
	add_child(we)

	_sun = DirectionalLight3D.new()
	_sun.rotation_degrees = Vector3(-48.0, -32.0, 0.0)
	_sun.light_color = Color(1.0, 0.95, 0.84)
	_sun.light_energy = 1.16
	_sun.shadow_enabled = true
	_sun.directional_shadow_max_distance = 82.0
	_sun.directional_shadow_mode = DirectionalLight3D.SHADOW_ORTHOGONAL
	_sun.shadow_blur = 1.6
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
		_env.glow_intensity = 0.54 if high else 0.42
		_env.glow_strength = 0.96 if high else 0.88
		_env.glow_bloom = 0.14 if high else 0.08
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

	# Lush left (grove) & right (garden/fountain) grass wings + stone curbs
	_box(root, Vector3(-11.6, 0.02, 5.4), Vector3(7.4, 0.08, 21.8), GRASS, 0.94)
	_box(root, Vector3(11.6, 0.02, 5.4), Vector3(7.4, 0.08, 21.8), GRASS, 0.94)
	_box(root, Vector3(0.0, 0.02, 15.6), Vector3(31.2, 0.08, 2.4), GRASS_DARK, 0.95)
	for curb_x in [-7.85, 7.85]:
		_box(root, Vector3(curb_x, 0.09, 5.4), Vector3(0.24, 0.18, 21.4), CREAM.darkened(0.08), 0.84)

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

	for lp in [Vector3(-3.6, 0.0, 0.4), Vector3(3.6, 0.0, 0.4), Vector3(-3.6, 0.0, 12.2), Vector3(3.6, 0.0, 12.2)]:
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
		var tint := SAND.lightened(0.09 if i % 3 == 0 else 0.05)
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
	# 5 courtyard NPCs: 2 guides + 3 strolling classmates who move smoothly & wave when student nears
	var specs := [
		["أستاذ كريم", Vector3(2.8, 0.0, -2.9), Vector3(2.8, 0.0, -2.9), "male", TEAL, GOLD, 1.0, false],
		["أستاذة سلمى", Vector3(-5.0, 0.0, 3.8), Vector3(-5.0, 0.0, 3.8), "female", Color(0.52, 0.34, 0.74), GOLD, 1.0, false],
		["نورة", Vector3(4.6, 0.0, 7.6), Vector3(6.8, 0.0, 11.4), "female", Color(0.92, 0.46, 0.58), TEAL, 0.86, true],
		["يوسف", Vector3(-5.4, 0.0, 0.2), Vector3(-3.6, 0.0, 5.2), "male", Color(0.24, 0.50, 0.90), GOLD, 0.88, true],
		["مريم", Vector3(7.4, 0.0, -1.2), Vector3(3.8, 0.0, 1.6), "female", Color(0.94, 0.60, 0.22), TEAL_DARK, 0.86, true],
	]
	for i in range(specs.size()):
		var npc := TeacherNPC.new()
		npc.position = specs[i][1]
		npc.rotation.y = 0.0
		add_child(npc)
		npc.build(specs[i][0], i, specs[i][3], specs[i][4], specs[i][5], _bold)
		npc.scale = Vector3.ONE * float(specs[i][6])
		npc.set_labels_visible(true)
		if i == 0:
			_guide_teacher = npc
		_courtyard_npcs.append({
			"node": npc,
			"home": specs[i][1],
			"patrol_to": specs[i][2],
			"roaming": bool(specs[i][7]),
			"phase": float(i) * 1.35,
		})


func _update_courtyard_npcs(player_pos: Vector3, delta: float) -> void:
	for entry in _courtyard_npcs:
		var npc: TeacherNPC = entry["node"]
		if not is_instance_valid(npc):
			continue
		if bool(entry["roaming"]):
			var dist_p := Vector2(npc.global_position.x - player_pos.x, npc.global_position.z - player_pos.z).length()
			# Pause strolling to wave warmly when the player comes close!
			if dist_p > 3.8:
				entry["phase"] = float(entry["phase"]) + delta * 0.38
				var t := 0.5 - 0.5 * cos(float(entry["phase"]))
				var home: Vector3 = entry["home"]
				var dest: Vector3 = entry["patrol_to"]
				var prev_pos := npc.position
				npc.position = home.lerp(dest, t)
				var move_v := npc.position - prev_pos
				if move_v.length_squared() > 0.000001:
					var move_yaw := atan2(move_v.x, move_v.z)
					npc.rotation.y = lerp_angle(npc.rotation.y, move_yaw, minf(1.0, delta * 5.0))
		npc.update_npc(player_pos, delta)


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

func _style(bg: Color, radius: int = 18, border: Color = Color(0, 0, 0, 0), border_w: int = 0) -> StyleBoxFlat:
	var s := StyleBoxFlat.new()
	s.bg_color = bg
	s.corner_radius_top_left = radius
	s.corner_radius_top_right = radius
	s.corner_radius_bottom_left = radius
	s.corner_radius_bottom_right = radius
	s.content_margin_left = 16
	s.content_margin_right = 16
	s.content_margin_top = 12
	s.content_margin_bottom = 12
	if border_w > 0:
		s.border_color = border
		s.border_width_left = border_w
		s.border_width_right = border_w
		s.border_width_top = border_w
		s.border_width_bottom = border_w
	s.shadow_color = Color(0.03, 0.10, 0.09, 0.35)
	s.shadow_size = 8
	s.shadow_offset = Vector2(0, 3)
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


func _hud_button(text: String, bg: Color, fg: Color, size_px: int = 21) -> Button:
	var b := Button.new()
	b.text = text
	b.add_theme_font_override("font", _bold)
	b.add_theme_font_size_override("font_size", size_px)
	b.add_theme_color_override("font_color", fg)
	b.add_theme_color_override("font_hover_color", fg)
	b.add_theme_color_override("font_pressed_color", fg)
	b.add_theme_stylebox_override("normal", _style(bg, 16))
	b.add_theme_stylebox_override("hover", _style(bg.lightened(0.08), 16))
	b.add_theme_stylebox_override("pressed", _style(bg.darkened(0.10), 16))
	b.add_theme_stylebox_override("disabled", _style(bg.darkened(0.25), 16))
	b.text_direction = Control.TEXT_DIRECTION_RTL
	b.language = "ar"
	b.custom_minimum_size = Vector2(0, 52)
	return b


func _build_hud() -> void:
	var layer := CanvasLayer.new()
	add_child(layer)

	# Top objective & status bar
	var top := PanelContainer.new()
	top.set_anchors_preset(Control.PRESET_TOP_WIDE)
	top.offset_left = 12
	top.offset_right = -12
	top.offset_top = 10
	top.add_theme_stylebox_override("panel", _style(Color(0.04, 0.24, 0.21, 0.88), 20, Color(0.95, 0.72, 0.06, 0.45), 2))
	layer.add_child(top)
	var top_box := VBoxContainer.new()
	top_box.add_theme_constant_override("separation", 2)
	top.add_child(top_box)
	_objective_label = _hud_label("بنجهّز مدرستك الذهبية…", 24, Color.WHITE, true)
	_objective_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	top_box.add_child(_objective_label)
	_status_label = _hud_label("", 18, Color(1.0, 0.91, 0.62))
	_status_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	top_box.add_child(_status_label)

	# Demo mode badge (only shown when demo_mode is active)
	_demo_badge = PanelContainer.new()
	_demo_badge.set_anchors_preset(Control.PRESET_TOP_RIGHT)
	_demo_badge.offset_left = -310
	_demo_badge.offset_right = -14
	_demo_badge.offset_top = 104
	_demo_badge.add_theme_stylebox_override("panel", _style(Color(0.76, 0.34, 0.14, 0.92), 14, GOLD, 2))
	_demo_badge.visible = _demo_mode
	layer.add_child(_demo_badge)
	var demo_lbl := _hud_label("وضع تجريبي — بدون حفظ XP أو أشجار", 16, Color.WHITE, true)
	demo_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	demo_lbl.autowrap_mode = TextServer.AUTOWRAP_OFF
	_demo_badge.add_child(demo_lbl)

	# Always-visible FPS + Quality badge
	_fps_label = _hud_label("FPS 60 • متوسطة", 16, Color.WHITE, true)
	_fps_label.set_anchors_preset(Control.PRESET_TOP_LEFT)
	_fps_label.offset_left = 14
	_fps_label.offset_top = 104
	_fps_label.custom_minimum_size = Vector2(220, 28)
	_fps_label.autowrap_mode = TextServer.AUTOWRAP_OFF
	_fps_label.add_theme_color_override("font_shadow_color", Color(0, 0, 0, 0.7))
	_fps_label.add_theme_constant_override("shadow_offset_x", 1)
	_fps_label.add_theme_constant_override("shadow_offset_y", 1)
	layer.add_child(_fps_label)

	# Top-left navigation & settings controls (keeps switch to old school!)
	var switch_box := VBoxContainer.new()
	switch_box.set_anchors_preset(Control.PRESET_TOP_LEFT)
	switch_box.offset_left = 12
	switch_box.offset_top = 136
	switch_box.add_theme_constant_override("separation", 7)
	layer.add_child(switch_box)

	var old_btn := _hud_button("المدرسة القديمة", Color(1, 1, 1, 0.92), TEAL_DARK, 18)
	old_btn.custom_minimum_size = Vector2(168, 44)
	old_btn.pressed.connect(func() -> void: _open_url("/game3d/"))
	switch_box.add_child(old_btn)

	var exit_btn := _hud_button("ارجع لرفيق", Color(1, 1, 1, 0.92), TEAL_DARK, 18)
	exit_btn.custom_minimum_size = Vector2(168, 44)
	exit_btn.pressed.connect(func() -> void: _open_url("/"))
	switch_box.add_child(exit_btn)

	_quality_btn = _hud_button("الجودة: متوسطة", Color(1, 1, 1, 0.92), TEAL_DARK, 18)
	_quality_btn.custom_minimum_size = Vector2(168, 44)
	_quality_btn.pressed.connect(func() -> void:
		var next_q := (_settings.quality + 1) % 3
		_settings.set_quality(next_q, true)
		_apply_env_quality()
		_audio.play_click())
	switch_box.add_child(_quality_btn)

	_mute_btn = _hud_button("الصوت: شغّال", Color(1, 1, 1, 0.92), TEAL_DARK, 18)
	_mute_btn.custom_minimum_size = Vector2(168, 44)
	_mute_btn.pressed.connect(func() -> void:
		var next_m := not _settings.muted
		_settings.set_muted(next_m)
		_audio.set_muted(next_m)
		_mute_btn.text = "الصوت: صامت" if next_m else "الصوت: شغّال"
		if not next_m:
			_audio.play_click())
	switch_box.add_child(_mute_btn)
	_mute_btn.text = "الصوت: صامت" if _settings.muted else "الصوت: شغّال"

	# Prominent «ارجع للساحة» button when inside a classroom or wing (top-right)
	_courtyard_btn = _hud_button("ارجع للساحة", GOLD, INK, 22)
	_courtyard_btn.set_anchors_preset(Control.PRESET_TOP_RIGHT)
	_courtyard_btn.offset_left = -214
	_courtyard_btn.offset_right = -14
	_courtyard_btn.offset_top = 154 if _demo_mode else 108
	_courtyard_btn.offset_bottom = 212 if _demo_mode else 166
	_courtyard_btn.visible = false
	_courtyard_btn.pressed.connect(_return_to_courtyard)
	layer.add_child(_courtyard_btn)

	# Bottom-right Interact button + Run toggle button
	_interact_btn = _hud_button("ابدأ المهمة", GOLD, INK, 24)
	_interact_btn.set_anchors_preset(Control.PRESET_BOTTOM_RIGHT)
	_interact_btn.offset_left = -262
	_interact_btn.offset_right = -18
	_interact_btn.offset_top = -104
	_interact_btn.offset_bottom = -28
	_interact_btn.visible = false
	_interact_btn.pressed.connect(_try_interact)
	layer.add_child(_interact_btn)

	_run_btn = _hud_button("جري", Color(0.08, 0.42, 0.37, 0.88), Color.WHITE, 19)
	_run_btn.set_anchors_preset(Control.PRESET_BOTTOM_LEFT)
	_run_btn.offset_left = 172
	_run_btn.offset_right = 256
	_run_btn.offset_top = -98
	_run_btn.offset_bottom = -42
	_run_btn.toggle_mode = true
	_run_btn.toggled.connect(func(on: bool) -> void:
		_player.virtual_run = on
		_run_btn.text = "يجري!" if on else "جري"
		_audio.play_click())
	layer.add_child(_run_btn)

	# Virtual joystick visuals (bottom-left)
	_joy_base = Panel.new()
	_joy_base.custom_minimum_size = Vector2(132, 132)
	_joy_base.set_anchors_preset(Control.PRESET_BOTTOM_LEFT)
	_joy_base.offset_left = 22
	_joy_base.offset_top = -166
	_joy_base.offset_right = 154
	_joy_base.offset_bottom = -34
	_joy_base.add_theme_stylebox_override("panel", _style(Color(1, 1, 1, 0.22), 66, Color(1, 1, 1, 0.50), 2))
	_joy_base.mouse_filter = Control.MOUSE_FILTER_IGNORE
	layer.add_child(_joy_base)
	_joy_knob = Panel.new()
	_joy_knob.set_anchors_preset(Control.PRESET_BOTTOM_LEFT)
	_joy_knob.offset_left = 62
	_joy_knob.offset_top = -126
	_joy_knob.offset_right = 114
	_joy_knob.offset_bottom = -74
	_joy_knob.add_theme_stylebox_override("panel", _style(Color(1, 1, 1, 0.60), 26))
	_joy_knob.mouse_filter = Control.MOUSE_FILTER_IGNORE
	layer.add_child(_joy_knob)

	_toast_label = _hud_label("", 22, Color.WHITE, true)
	_toast_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_toast_label.set_anchors_preset(Control.PRESET_CENTER_BOTTOM)
	_toast_label.offset_left = -360
	_toast_label.offset_right = 360
	_toast_label.offset_top = -194
	_toast_label.offset_bottom = -140
	_toast_label.add_theme_color_override("font_shadow_color", Color(0, 0, 0, 0.72))
	_toast_label.add_theme_constant_override("shadow_offset_x", 2)
	_toast_label.add_theme_constant_override("shadow_offset_y", 2)
	layer.add_child(_toast_label)

	_build_aim_hud(layer)
	_build_start_overlay(layer)
	_build_mission_panel(layer)


func _centered_panel(layer: CanvasLayer, width: float, height: float = 520.0) -> PanelContainer:
	var panel := PanelContainer.new()
	panel.set_anchors_preset(Control.PRESET_CENTER)
	panel.offset_left = -width / 2.0
	panel.offset_right = width / 2.0
	panel.offset_top = -height / 2.0
	panel.offset_bottom = height / 2.0
	panel.add_theme_stylebox_override("panel", _style(Color(1.0, 0.99, 0.95, 0.98), 26, TEAL, 3))
	layer.add_child(panel)
	return panel


func _build_start_overlay(layer: CanvasLayer) -> void:
	_start_overlay = _centered_panel(layer, 640, 520)
	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", 14)
	box.alignment = BoxContainer.ALIGNMENT_CENTER
	_start_overlay.add_child(box)
	_start_title = _hud_label("مدرسة رفيق — النسخة الذهبية HDR", 35, TEAL_DARK, true)
	_start_title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	box.add_child(_start_title)
	_start_body = _hud_label("ادخل جناح الفصول واستكشف كل موادك الدراسية!\nكلّم أستاذ كريم أو معلم أي فصل وصلّح غلطة من دفترك ببلاستر النجوم… وازرع شجرتك باسمك في حديقة أشجارك!", 22, INK)
	_start_body.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	box.add_child(_start_body)
	var hint := _hud_label("المشي: الأسهم أو WASD أو عصاية اللمس — الكاميرا: اسحب الشاشة — التفاعل: E", 18, Color(0.36, 0.40, 0.44))
	hint.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	box.add_child(hint)
	_start_btn = _hud_button("ابدأ الاستكشاف", TEAL, Color.WHITE, 26)
	_start_btn.custom_minimum_size = Vector2(0, 64)
	_start_btn.pressed.connect(_on_start_pressed)
	box.add_child(_start_btn)
	var old_link := _hud_button("أو العب في المدرسة القديمة", Color(0.93, 0.95, 0.94), TEAL_DARK, 20)
	old_link.pressed.connect(func() -> void: _open_url("/game3d/"))
	box.add_child(old_link)


func _build_mission_panel(layer: CanvasLayer) -> void:
	# 2D Touch-Choice Alternative panel (accessible directly from Star Blaster Aim mode!)
	_mission_panel = _centered_panel(layer, 680, 620)
	_mission_panel.visible = false
	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", 12)
	_mission_panel.add_child(box)
	_mission_title = _hud_label("مهمة الشجرة — اختيار باللمس", 28, TEAL_DARK, true)
	_mission_title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	box.add_child(_mission_title)
	_mission_prompt = _hud_label("", 24, INK, true)
	_mission_prompt.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	box.add_child(_mission_prompt)
	_options_box = VBoxContainer.new()
	_options_box.add_theme_constant_override("separation", 10)
	box.add_child(_options_box)
	_feedback_label = _hud_label("", 20, TEAL_DARK)
	_feedback_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	box.add_child(_feedback_label)
	var footer := HBoxContainer.new()
	footer.add_theme_constant_override("separation", 10)
	footer.alignment = BoxContainer.ALIGNMENT_CENTER
	box.add_child(footer)
	var back_aim := _hud_button("ارجع لبلاستر النجوم", TEAL, Color.WHITE, 20)
	back_aim.custom_minimum_size = Vector2(220, 48)
	back_aim.pressed.connect(func() -> void:
		if _aim_active and not _graded_for_question:
			_panel_open = false
			_mission_panel.visible = false
			_aim_crosshair_ctrl.visible = true
			_audio.play_click())
	footer.add_child(back_aim)
	_mission_close_btn = _hud_button("إغلاق", Color(0.93, 0.95, 0.94), TEAL_DARK, 20)
	_mission_close_btn.custom_minimum_size = Vector2(180, 48)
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

	# Top Arabic RTL question banner during Star Blaster Aim Mode
	var banner := PanelContainer.new()
	banner.set_anchors_preset(Control.PRESET_TOP_WIDE)
	banner.offset_left = 16
	banner.offset_right = -16
	banner.offset_top = 10
	banner.add_theme_stylebox_override("panel", _style(Color(0.04, 0.22, 0.20, 0.94), 22, GOLD, 2))
	_aim_layer.add_child(banner)
	var b_box := VBoxContainer.new()
	b_box.add_theme_constant_override("separation", 4)
	banner.add_child(b_box)
	_aim_title_label = _hud_label("بلاستر النجوم — مهمة الشجرة", 20, GOLD, true)
	_aim_title_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	b_box.add_child(_aim_title_label)
	_aim_prompt_label = _hud_label("", 25, Color.WHITE, true)
	_aim_prompt_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	b_box.add_child(_aim_prompt_label)

	# Bottom aim action toolbar (Fire button + Touch-Choice alternative + Close)
	_aim_fire_btn = _hud_button("★ أطلق النجوم ★", GOLD, INK, 25)
	_aim_fire_btn.set_anchors_preset(Control.PRESET_CENTER_BOTTOM)
	_aim_fire_btn.offset_left = -150
	_aim_fire_btn.offset_right = 150
	_aim_fire_btn.offset_top = -96
	_aim_fire_btn.offset_bottom = -24
	_aim_fire_btn.pressed.connect(_try_fire_star_blaster)
	_aim_layer.add_child(_aim_fire_btn)

	_aim_touch_btn = _hud_button("اختيار باللمس", Color(1, 1, 1, 0.94), TEAL_DARK, 19)
	_aim_touch_btn.set_anchors_preset(Control.PRESET_BOTTOM_LEFT)
	_aim_touch_btn.offset_left = 18
	_aim_touch_btn.offset_right = 204
	_aim_touch_btn.offset_top = -84
	_aim_touch_btn.offset_bottom = -28
	_aim_touch_btn.pressed.connect(_open_touch_choice_fallback)
	_aim_layer.add_child(_aim_touch_btn)

	_aim_close_btn = _hud_button("خروج", Color(0.86, 0.34, 0.24, 0.94), Color.WHITE, 19)
	_aim_close_btn.set_anchors_preset(Control.PRESET_BOTTOM_RIGHT)
	_aim_close_btn.offset_left = -156
	_aim_close_btn.offset_right = -18
	_aim_close_btn.offset_top = -84
	_aim_close_btn.offset_bottom = -28
	_aim_close_btn.pressed.connect(_close_mission)
	_aim_layer.add_child(_aim_close_btn)

	# Feedback overlay card shown after server grading
	_aim_feedback_panel = PanelContainer.new()
	_aim_feedback_panel.set_anchors_preset(Control.PRESET_CENTER_BOTTOM)
	_aim_feedback_panel.offset_left = -330
	_aim_feedback_panel.offset_right = 330
	_aim_feedback_panel.offset_top = -280
	_aim_feedback_panel.offset_bottom = -26
	_aim_feedback_panel.add_theme_stylebox_override("panel", _style(Color(1.0, 0.99, 0.95, 0.98), 24, TEAL, 3))
	_aim_feedback_panel.visible = false
	_aim_layer.add_child(_aim_feedback_panel)
	var fb_box := VBoxContainer.new()
	fb_box.add_theme_constant_override("separation", 10)
	fb_box.alignment = BoxContainer.ALIGNMENT_CENTER
	_aim_feedback_panel.add_child(fb_box)
	_aim_feedback_title = _hud_label("", 28, TEAL_DARK, true)
	_aim_feedback_title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	fb_box.add_child(_aim_feedback_title)
	_aim_feedback_body = _hud_label("", 21, INK)
	_aim_feedback_body.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	fb_box.add_child(_aim_feedback_body)
	_aim_feedback_action_btn = _hud_button("شوف شجرتك", TEAL, Color.WHITE, 23)
	_aim_feedback_action_btn.custom_minimum_size = Vector2(260, 54)
	_aim_feedback_action_btn.pressed.connect(_close_mission)
	fb_box.add_child(_aim_feedback_action_btn)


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


func _show_toast(text: String) -> void:
	_toast_label.text = text
	_toast_time = 3.4


func _open_url(url: String) -> void:
	if OS.has_feature("web"):
		JavaScriptBridge.eval("window.location.href = %s;" % JSON.stringify(url), true)
	else:
		OS.shell_open("https://study.claimer.cc" + url)


# ------------------------------------------------------------------ API & session flow

func _fetch_golden() -> void:
	_api.fetch_golden(func(status: int, body: Dictionary) -> void:
		_loaded = true
		_demo_mode = _api.demo_mode or bool(body.get("demo", false))
		if _demo_badge:
			_demo_badge.visible = _demo_mode
			if _courtyard_btn:
				_courtyard_btn.offset_top = 154 if _demo_mode else 108
				_courtyard_btn.offset_bottom = 212 if _demo_mode else 166
		if status == 401 or bool(body.get("loginRequired", false)):
			_login_required = true
			_objective_label.text = "سجّل دخولك في رفيق الأول عشان فصولك ومهمتك وشجرتك يتحفظوا باسمك"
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
		_status_label.text = "%s  •  وضع تجريبي (%d فصول — بدون حفظ XP أو أشجار)" % [_student_name, _wing.classrooms.size()]
	else:
		_status_label.text = "%s   •   XP: %d   •   أشجارك: %d   •   فصولك: %d" % [_student_name, _xp_total, _trees.size(), _wing.classrooms.size()]

	if _current_classroom_idx >= 0:
		var cname := _wing.get_classroom_name(_current_classroom_idx)
		_objective_label.text = "أنت داخل فصل %s — كلّم المعلم للتحدي أو اضغط «ارجع للساحة»" % cname
	elif not _mission.is_empty():
		var subject := str(_mission.get("subjectName", ""))
		_objective_label.text = "ادخل فصولك أو روح لأستاذ كريم وصلّح غلطة%s ببلاستر النجوم!" % ((" في " + subject) if subject != "" else "")
	else:
		_objective_label.text = "دفتر أخطائك نضيف! استكشف فصولك وشوف حديقة أشجارك"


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
	_show_toast("أهلاً بيك يا %s! ادخل جناح الفصول أو كلّم أستاذ كريم" % (_student_name if _student_name != "" else "بطل"))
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
	_player.set_in_yard(true)
	_player.snap_camera()
	_current_classroom_idx = -1
	_in_wing = false
	_courtyard_btn.visible = false
	_refresh_objective()
	_show_toast("رجعت للساحة المشمسة!")
	_publish_qa_state()


# ------------------------------------------------------------------ interaction & Star Blaster mission

func _find_interact_target() -> Dictionary:
	var p := _player.global_position
	if _guide_teacher and p.distance_to(_guide_teacher.global_position) < 3.6:
		return { "kind": "guide", "teacher": _guide_teacher }
	var room_teacher := _wing.find_nearest_teacher(p, 3.8)
	if room_teacher != null:
		return { "kind": "room_teacher", "teacher": room_teacher }
	return {}


func _try_interact() -> void:
	if not _started or _aim_active or _panel_open or _submitting:
		return
	var target := _find_interact_target()
	if target.is_empty():
		return
	_audio.unlock()
	if _mission.is_empty():
		_audio.play_correct()
		_player.celebrate()
		_show_toast("برافو! دفتر أخطائك نضيف، استمتع باستكشاف فصولك وحديقة أشجارك")
		return
	var room_idx := _current_classroom_idx
	if room_idx < 0:
		room_idx = _wing.find_classroom_for_subject(str(_mission.get("subjectName", "")))
	_start_star_blaster_mission(room_idx)


func _start_star_blaster_mission(room_idx: int) -> void:
	var safe_idx := clampi(room_idx, 0, maxi(0, _wing.classrooms.size() - 1))
	_wing.ensure_classroom_built(safe_idx)
	# Make sure target classroom interior & warm light are visible for aiming
	if safe_idx >= 0 and safe_idx < _wing.classrooms.size():
		var c: Dictionary = _wing.classrooms[safe_idx]
		var iroot: Node3D = c["interior_root"]
		if is_instance_valid(iroot):
			iroot.visible = true
		var l: OmniLight3D = c["light"]
		if is_instance_valid(l):
			l.visible = true
		var t: TeacherNPC = c["teacher"]
		if is_instance_valid(t):
			t.set_labels_visible(false)

	var q: Dictionary = _mission.get("question", {})
	var options: Array = q.get("options", [])
	var subject := str(_mission.get("subjectName", ""))
	var pending := int(_mission.get("pendingPoints", 0))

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

	var title_suffix := (" — " + subject) if subject != "" else ""
	if _demo_mode:
		_aim_title_label.text = "بلاستر النجوم (تجريبي — بدون XP أو شجرة)" + title_suffix
	elif pending > 0:
		_aim_title_label.text = "مهمة الشجرة%s • +%d نقط + XP" % [title_suffix, pending]
	else:
		_aim_title_label.text = "مهمة الشجرة" + title_suffix
	_aim_prompt_label.text = str(q.get("prompt", ""))

	_aim_feedback_panel.visible = false
	_aim_fire_btn.disabled = false
	_aim_fire_btn.visible = true
	_aim_touch_btn.visible = true
	_aim_crosshair_ctrl.visible = true
	_aim_layer.visible = true
	_interact_btn.visible = false
	_courtyard_btn.visible = false

	var sz := get_viewport().get_visible_rect().size
	_crosshair_pos = Vector2(sz.x * 0.5, sz.y * 0.48)
	_crosshair_locked = false
	_aim_crosshair_ctrl.queue_redraw()
	_audio.play_click()
	_publish_qa_state()


func _open_touch_choice_fallback() -> void:
	if not _aim_active or _graded_for_question or _submitting:
		return
	_panel_open = true
	_aim_crosshair_ctrl.visible = false
	var q: Dictionary = _mission.get("question", {})
	var subject := str(_mission.get("subjectName", ""))
	var pending := int(_mission.get("pendingPoints", 0))
	_mission_title.text = "اختيار باللمس" + ((" — " + subject) if subject != "" else "")
	_mission_prompt.text = str(q.get("prompt", ""))
	if _demo_mode:
		_feedback_label.text = "سؤال تجريبي — لا تُحفظ نقاط XP أو شجرة"
	elif pending > 0:
		_feedback_label.text = "صلّحها وترجع لك %d نقط + XP وتزرع شجرتك" % pending
	else:
		_feedback_label.text = "صلّحها وازرع شجرتك باسمك"
	_mission_close_btn.text = "إغلاق"
	for child in _options_box.get_children():
		child.queue_free()
	var options: Array = q.get("options", [])
	for opt in options:
		var choice := str(opt)
		var btn := _hud_button(choice, Color(0.94, 0.97, 0.96), INK, 23)
		btn.custom_minimum_size = Vector2(0, 50)
		btn.pressed.connect(func() -> void: _submit_choice(choice, _aim.find_target_index_by_text(choice)))
		_options_box.add_child(btn)
	_mission_panel.visible = true
	_audio.play_click()
	_publish_qa_state()


func _close_mission() -> void:
	var was_correct := (_last_result == "correct")
	_panel_open = false
	_mission_panel.visible = false
	_aim_feedback_panel.visible = false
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
	if _started:
		_player.input_enabled = true
	if was_correct and not _demo_mode:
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
	_submitting = true
	_aim_locked = true
	_last_result = "submitting"
	if _panel_open:
		for child in _options_box.get_children():
			(child as Button).disabled = true
		_feedback_label.text = "بنصحّح إجابتك…"

	var q: Dictionary = _mission.get("question", {})
	_api.submit_golden_answer(str(q.get("questionId", "")), choice, func(status: int, body: Dictionary) -> void:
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
				_show_toast(err_msg)
			_publish_qa_state()
			return

		_graded_for_question = true
		var correct := bool(body.get("correct", false))
		var correct_ans := str(body.get("correctAnswer", ""))
		var explanation := str(body.get("explanation", ""))
		var is_demo := _demo_mode or bool(body.get("demo", false))

		if not is_demo:
			_xp_total = int(body.get("xpTotal", _xp_total))
			var trees: Variant = body.get("trees", null)
			if typeof(trees) == TYPE_ARRAY:
				_trees = trees

		var title_txt := ""
		var body_txt := ""
		var action_txt := "إغلاق"

		if correct:
			_last_result = "correct"
			_audio.play_celebration()
			_player.celebrate()
			if hit_idx >= 0 and _aim_active:
				_aim.show_correct_reaction(hit_idx)
			if is_demo:
				title_txt = "أحسنت! إجابة صحيحة"
				body_txt = "وضع تجريبي — الإجابة لا تحفظ نقاط XP أو شجرة.\n" + explanation
				action_txt = "ارجع للاستكشاف"
				_mission = {}
			else:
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
			action_txt = "حاول تاني"

		if _panel_open:
			_feedback_label.text = title_txt + "\n" + body_txt
			_mission_close_btn.text = action_txt
		else:
			_pending_feedback = { "title": title_txt, "body": body_txt, "action": action_txt, "correct": correct }
			_feedback_delay_timer = 0.72
			_aim_fire_btn.visible = false
			_aim_touch_btn.visible = false

		_refresh_objective()
		_publish_qa_state())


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
			var delta := drag.position - _joy_origin
			if delta.length() > 52.0:
				delta = delta.normalized() * 52.0
			_player.virtual_move = delta / 52.0
			_joy_knob.offset_left = 62.0 + delta.x
			_joy_knob.offset_right = 114.0 + delta.x
			_joy_knob.offset_top = -126.0 + delta.y
			_joy_knob.offset_bottom = -74.0 + delta.y
		elif drag.index == _cam_touch_id:
			_player.add_orbit_delta(drag.relative.x, drag.relative.y)


func _reset_joy_knob() -> void:
	_joy_knob.offset_left = 62.0
	_joy_knob.offset_right = 114.0
	_joy_knob.offset_top = -126.0
	_joy_knob.offset_bottom = -74.0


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

	if _player:
		var p_pos := _player.global_position
		_update_courtyard_npcs(p_pos, delta)
		_wing.update_wing(p_pos, delta, _started)

		if _aim_active:
			_update_aim_loop(delta)
		else:
			# Track courtyard vs school wing vs inside classroom
			var in_yard := p_pos.z > GoldenClassroomBuilder.FACADE_Z + 0.5
			_player.set_in_yard(in_yard)
			var next_in_wing := p_pos.z < GoldenClassroomBuilder.FACADE_Z - 0.3
			var next_room := _wing.get_classroom_index_at(p_pos)
			if next_room != _current_classroom_idx or next_in_wing != _in_wing:
				_current_classroom_idx = next_room
				_in_wing = next_in_wing
				_courtyard_btn.visible = _started and (_current_classroom_idx >= 0 or _in_wing)
				_refresh_objective()

			# Update interact button only when target changes
			if _started and not _panel_open:
				var target := _find_interact_target()
				var key := ""
				if not target.is_empty():
					var t: TeacherNPC = target["teacher"]
					key = str(target["kind"]) + ":" + t.teacher_name
					if key != _last_interact_key:
						_last_interact_key = key
						_interact_btn.text = ("ابدأ المهمة" if not _mission.is_empty() else ("كلّم " + t.teacher_name))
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
	var state := {
		"ready": _loaded,
		"started": _started,
		"demoMode": _demo_mode,
		"student": _student_name,
		"subjectsCount": _wing.classrooms.size() if _wing else 0,
		"builtClassrooms": _wing.get_built_classroom_count() if _wing else 0,
		"inClassroom": _current_classroom_idx >= 0,
		"currentSubject": _wing.get_classroom_name(_current_classroom_idx) if (_wing and _current_classroom_idx >= 0) else "",
		"trees": _trees.size(),
		"treeNodes": _tree_nodes.size(),
		"npcCount": _courtyard_npcs.size() + (_wing.teachers.size() if _wing else 0),
		"missionQuestionId": str(_mission.get("question", {}).get("questionId", "")) if not _mission.is_empty() else "",
		"aimActive": _aim_active,
		"panelOpen": _panel_open,
		"lastResult": _last_result,
		"loginRequired": _login_required,
		"fps": Engine.get_frames_per_second(),
		"quality": _settings.quality if _settings else -1,
		"player": {
			"x": _player.global_position.x if _player else 0.0,
			"z": _player.global_position.z if _player else 0.0,
		},
	}
	JavaScriptBridge.eval("window.__rafiqGoldenState = %s;" % JSON.stringify(state), true)
