extends Node3D
class_name GoldenSlice

## «الشريحة الذهبية» — a small, polished corner of the living Rafiq school:
## stylized courtyard + classroom door, animated student (walk / idle /
## celebrate), five NPCs, and ONE mission from the student's own mistake
## notebook. Fixing the mistake plants a named tree that the server keeps,
## so it is still here when the student comes back. Grading, points and XP
## are server-only; the correct answer never reaches the game before submit.
## Everything is procedural (zero download cost beyond the shared engine).

const TEAL := Color(0.078, 0.42, 0.37)
const TEAL_DARK := Color(0.05, 0.30, 0.27)
const GOLD := Color(0.95, 0.71, 0.03)
const CREAM := Color(0.96, 0.87, 0.70)
const SAND := Color(0.80, 0.65, 0.44)
const TERRA := Color(0.85, 0.42, 0.28)
const GRASS := Color(0.26, 0.62, 0.30)
const GRASS_DARK := Color(0.17, 0.48, 0.24)
const WOOD := Color(0.62, 0.42, 0.24)
const INK := Color(0.10, 0.13, 0.15)

var _font: Font
var _bold: Font
var _api: ApiClient
var _audio: AudioSynth
var _settings: SettingsManager
var _player: PlayerController
var _sun: DirectionalLight3D
var _env: Environment
var _door_hinge: Node3D
var _door_open_amount: float = 0.0
var _door_was_open: bool = false
var _npcs: Array = []
var _grove: Node3D
var _tree_nodes: Dictionary = {}
var _confetti: CPUParticles3D

var _started: bool = false
var _student_name: String = ""
var _xp_total: int = 0
var _trees: Array = []
var _mission: Dictionary = {}
var _panel_open: bool = false
var _submitting: bool = false
var _last_result: String = "none"
var _login_required: bool = false
var _loaded: bool = false
var _qa_timer: float = 0.0
var _time: float = 0.0

# HUD
var _objective_label: Label
var _status_label: Label
var _fps_label: Label
var _interact_btn: Button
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
var _toast_time: float = 0.0
var _joy_base: Panel
var _joy_knob: Panel
var _joy_touch_id: int = -1
var _joy_origin: Vector2 = Vector2.ZERO
var _cam_touch_id: int = -1


func _ready() -> void:
	_load_fonts()
	_build_environment()
	_build_courtyard()
	_build_building()
	_build_grove()
	_build_npcs()

	_audio = AudioSynth.new()
	add_child(_audio)
	_api = ApiClient.new()
	add_child(_api)

	_player = PlayerController.new()
	_player.position = Vector3(0.0, 0.05, 10.5)
	_player.orbit_yaw = 0.0
	_player.orbit_pitch = -0.22
	add_child(_player)
	_player.set_facing_yaw(PI)
	_player.set_in_yard(true)
	_player.input_enabled = false
	_player.step_taken.connect(func() -> void: _audio.play_step())
	get_viewport().size_changed.connect(func() -> void:
		_player.update_camera_for_viewport(get_viewport().get_visible_rect().size))
	_player.update_camera_for_viewport(get_viewport().get_visible_rect().size)
	_player.snap_camera()

	_settings = SettingsManager.new()
	add_child(_settings)
	_settings.setup(_sun, null)
	_audio.set_muted(_settings.muted)
	_settings.auto_low_triggered.connect(func() -> void:
		_apply_env_quality()
		_show_toast("خفّضنا الجودة تلقائيًا عشان اللعبة تمشي أسرع على جهازك"))
	_apply_env_quality()

	_build_confetti()
	_build_hud()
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


# ------------------------------------------------------------------ world

func _mat(color: Color, roughness: float = 0.72, emission: float = 0.0) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.roughness = roughness
	m.metallic = 0.0
	if emission > 0.0:
		m.emission_enabled = true
		m.emission = color
		m.emission_energy_multiplier = emission
	return m


func _box(parent: Node3D, pos: Vector3, size: Vector3, color: Color, rough: float = 0.72, emission: float = 0.0) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var mesh := BoxMesh.new()
	mesh.size = size
	mesh.material = _mat(color, rough, emission)
	mi.mesh = mesh
	mi.position = pos
	parent.add_child(mi)
	return mi


func _sphere(parent: Node3D, pos: Vector3, radius: float, color: Color, scale_v: Vector3 = Vector3.ONE, rough: float = 0.7) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var mesh := SphereMesh.new()
	mesh.radius = radius
	mesh.height = radius * 2.0
	mesh.radial_segments = 18
	mesh.rings = 12
	mesh.material = _mat(color, rough)
	mi.mesh = mesh
	mi.position = pos
	mi.scale = scale_v
	parent.add_child(mi)
	return mi


func _cylinder(parent: Node3D, pos: Vector3, radius: float, height: float, color: Color, rough: float = 0.7) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var mesh := CylinderMesh.new()
	mesh.top_radius = radius
	mesh.bottom_radius = radius
	mesh.height = height
	mesh.radial_segments = 16
	mesh.material = _mat(color, rough)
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
	l.outline_modulate = Color(0.04, 0.12, 0.11, 0.95)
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
	sky_mat.sky_top_color = Color(0.30, 0.62, 0.92)
	sky_mat.sky_horizon_color = Color(0.82, 0.92, 0.98)
	sky_mat.ground_bottom_color = Color(0.45, 0.40, 0.30)
	sky_mat.ground_horizon_color = Color(0.86, 0.84, 0.74)
	sky_mat.sun_angle_max = 24.0
	sky.sky_material = sky_mat
	_env.sky = sky
	_env.background_mode = Environment.BG_SKY
	_env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	_env.ambient_light_energy = 0.42
	_env.reflected_light_source = Environment.REFLECTION_SOURCE_SKY
	_env.tonemap_mode = Environment.TONE_MAPPER_ACES
	_env.tonemap_exposure = 0.74
	_env.adjustment_enabled = true
	_env.adjustment_contrast = 1.10
	_env.adjustment_saturation = 1.16
	_env.glow_enabled = true
	_env.glow_intensity = 0.38
	_env.glow_strength = 0.85
	_env.glow_bloom = 0.06
	_env.fog_enabled = true
	_env.fog_light_color = Color(0.82, 0.90, 0.96)
	_env.fog_density = 0.006
	we.environment = _env
	add_child(we)

	_sun = DirectionalLight3D.new()
	_sun.rotation_degrees = Vector3(-52.0, -34.0, 0.0)
	_sun.light_color = Color(1.0, 0.94, 0.84)
	_sun.light_energy = 0.98
	_sun.shadow_enabled = true
	_sun.directional_shadow_max_distance = 70.0
	_sun.directional_shadow_mode = DirectionalLight3D.SHADOW_ORTHOGONAL
	_sun.shadow_blur = 1.6
	add_child(_sun)

	# Puffy stylized clouds (no shadows, cheap).
	var cloud_mat := _mat(Color(1, 1, 1, 0.92), 1.0)
	cloud_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	cloud_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	for spec in [[-16, 15, -26, 3.2], [10, 17, -30, 4.0], [22, 14, -14, 2.6], [-24, 16, -8, 2.8]]:
		var cloud := Node3D.new()
		cloud.position = Vector3(spec[0], spec[1], spec[2])
		add_child(cloud)
		for off in [Vector3.ZERO, Vector3(1.7, -0.25, 0.2), Vector3(-1.7, -0.3, -0.1), Vector3(0.6, 0.55, -0.2)]:
			var puff := _sphere(cloud, off * float(spec[3]) * 0.42, float(spec[3]) * 0.42, Color.WHITE, Vector3(1.25, 0.62, 0.9))
			puff.material_override = cloud_mat
			puff.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF


func _apply_env_quality() -> void:
	if _env and _settings:
		_env.glow_enabled = _settings.quality > SettingsManager.Quality.LOW
		_env.fog_enabled = _settings.quality > SettingsManager.Quality.LOW


func _build_courtyard() -> void:
	var root := Node3D.new()
	add_child(root)
	# Paved courtyard with a warm checker + central path to the classroom door.
	_box(root, Vector3(0, -0.06, 5), Vector3(30, 0.12, 24), SAND, 0.9)
	for ix in range(-7, 8):
		for iz in range(-2, 9):
			if (ix + iz) % 2 == 0:
				var tile := _box(root, Vector3(ix * 2.0, 0.012, iz * 2.0 + 1.0), Vector3(1.92, 0.025, 1.92), SAND.lightened(0.07), 0.92)
				tile.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_box(root, Vector3(0, 0.03, 4.5), Vector3(3.4, 0.06, 19), Color(0.05, 0.33, 0.29), 0.85)
	_box(root, Vector3(0, 0.045, 4.5), Vector3(0.28, 0.03, 19), GOLD, 0.6, 0.25)
	# Grass borders left (grove) and right (play corner).
	_box(root, Vector3(-11.2, 0.02, 5), Vector3(6.4, 0.08, 22), GRASS, 0.95)
	_box(root, Vector3(11.2, 0.02, 5), Vector3(6.4, 0.08, 22), GRASS, 0.95)
	_box(root, Vector3(0, 0.02, 15.2), Vector3(30, 0.08, 2.4), GRASS_DARK, 0.95)
	_collider(Vector3(0, -0.3, 5), Vector3(34, 0.6, 30))
	# Bounds.
	_collider(Vector3(-14.6, 1.5, 5), Vector3(0.6, 3, 24))
	_collider(Vector3(14.6, 1.5, 5), Vector3(0.6, 3, 24))
	_collider(Vector3(0, 1.5, 16.6), Vector3(30, 3, 0.6))

	# Low fence + hedge around the back of the courtyard.
	for x in range(-14, 15, 2):
		_box(root, Vector3(x, 0.45, 15.9), Vector3(0.16, 0.9, 0.16), TEAL_DARK, 0.6)
	_box(root, Vector3(0, 0.82, 15.9), Vector3(29, 0.12, 0.1), TEAL, 0.6)
	for i in range(9):
		_sphere(root, Vector3(-12.8 + i * 3.2, 0.55, 15.2), 0.85, GRASS_DARK, Vector3(1.25, 0.72, 0.9), 0.95)

	# Flower beds + grass tufts as MultiMesh (one draw call each).
	_build_flowers(root)
	_build_grass_tufts(root)

	# Benches and lamps.
	for bx in [-5.6, 5.6]:
		var bench := Node3D.new()
		bench.position = Vector3(bx, 0, 9.5)
		bench.rotation.y = PI if bx < 0 else 0.0
		root.add_child(bench)
		_box(bench, Vector3(0, 0.48, 0), Vector3(2.2, 0.12, 0.55), WOOD, 0.65)
		_box(bench, Vector3(0, 0.92, -0.28), Vector3(2.2, 0.5, 0.1), WOOD.lightened(0.08), 0.65)
		for lx in [-0.9, 0.9]:
			_box(bench, Vector3(lx, 0.24, 0), Vector3(0.12, 0.48, 0.5), TEAL_DARK, 0.5)
		_collider(Vector3(bx, 0.5, 9.5), Vector3(2.3, 1.0, 0.7))
	for lp in [Vector3(-3.4, 0, 1.5), Vector3(3.4, 0, 1.5), Vector3(-3.4, 0, 12.5), Vector3(3.4, 0, 12.5)]:
		_cylinder(root, lp + Vector3(0, 1.5, 0), 0.07, 3.0, TEAL_DARK, 0.45)
		var bulb := _sphere(root, lp + Vector3(0, 3.15, 0), 0.21, Color(1.0, 0.86, 0.45), Vector3.ONE, 0.3)
		bulb.material_override = _mat(Color(1.0, 0.86, 0.45), 0.3, 1.6)

	# Bunting flags across the courtyard.
	var flag_colors := [TERRA, GOLD, TEAL, Color(0.35, 0.55, 0.95), Color(0.92, 0.45, 0.65)]
	for row_z in [2.5]:
		for i in range(15):
			var t := float(i) / 14.0
			var x := lerpf(-9.5, 9.5, t)
			var y := 5.7 - sin(t * PI) * 0.65
			var flag := _box(root, Vector3(x, y, row_z), Vector3(0.42, 0.52, 0.04), flag_colors[i % flag_colors.size()], 0.8)
			flag.rotation.z = sin(t * PI * 2.0) * 0.10
			flag.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF

	# Decorative trees on the play side.
	for tp in [Vector3(11.5, 0, -1.5), Vector3(12.3, 0, 7.5), Vector3(-13.0, 0, 12.8)]:
		_make_tree(root, tp, 1.15, GRASS_DARK)


func _build_flowers(root: Node3D) -> void:
	var mm := MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	mm.use_colors = true
	var mesh := SphereMesh.new()
	mesh.radius = 0.11
	mesh.height = 0.22
	mesh.radial_segments = 8
	mesh.rings = 6
	var mat := StandardMaterial3D.new()
	mat.vertex_color_use_as_albedo = true
	mat.roughness = 0.65
	mesh.material = mat
	mm.mesh = mesh
	var rng := RandomNumberGenerator.new()
	rng.seed = 20261217
	var spots: Array = []
	for i in range(130):
		var side := -1.0 if i % 2 == 0 else 1.0
		spots.append(Vector3(side * rng.randf_range(8.6, 13.6), 0.22, rng.randf_range(-4.5, 14.0)))
	mm.instance_count = spots.size()
	var colors := [Color(0.95, 0.45, 0.55), GOLD, Color(0.98, 0.96, 0.90), Color(0.65, 0.50, 0.95), TERRA]
	for i in range(spots.size()):
		var basis := Basis().scaled(Vector3.ONE * rng.randf_range(0.8, 1.35))
		mm.set_instance_transform(i, Transform3D(basis, spots[i]))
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
	mat.roughness = 0.95
	mesh.material = mat
	mm.mesh = mesh
	var rng := RandomNumberGenerator.new()
	rng.seed = 9917
	mm.instance_count = 160
	for i in range(160):
		var side := -1.0 if i % 2 == 0 else 1.0
		var pos := Vector3(side * rng.randf_range(8.4, 13.8), 0.24, rng.randf_range(-5.0, 14.5))
		var basis := Basis(Vector3.UP, rng.randf() * TAU).scaled(Vector3.ONE * rng.randf_range(0.8, 1.5))
		mm.set_instance_transform(i, Transform3D(basis, pos))
		mm.set_instance_color(i, GRASS.lerp(GRASS_DARK, rng.randf()))
	var mmi := MultiMeshInstance3D.new()
	mmi.multimesh = mm
	mmi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(mmi)


func _build_building() -> void:
	var root := Node3D.new()
	add_child(root)
	var wall := CREAM
	var trim := TEAL
	# Facade with a real doorway gap (door at x=0, width 1.7, height 2.9).
	_box(root, Vector3(-6.85, 3.4, -6), Vector3(12.3, 6.8, 0.7), wall, 0.85)
	_box(root, Vector3(6.85, 3.4, -6), Vector3(12.3, 6.8, 0.7), wall, 0.85)
	_box(root, Vector3(0, 4.85, -6), Vector3(1.7, 3.9, 0.7), wall, 0.85)
	_collider(Vector3(-6.85, 3.4, -6), Vector3(12.3, 6.8, 0.8))
	_collider(Vector3(6.85, 3.4, -6), Vector3(12.3, 6.8, 0.8))
	_collider(Vector3(0, 4.85, -6), Vector3(1.7, 3.9, 0.8))
	# Plinth, cornice, roof and sign band.
	_box(root, Vector3(0, 0.35, -5.95), Vector3(26.4, 0.7, 0.85), trim, 0.7)
	_box(root, Vector3(0, 6.95, -5.95), Vector3(26.6, 0.45, 1.0), TERRA, 0.7)
	_box(root, Vector3(0, 7.45, -7.2), Vector3(27.2, 0.55, 3.6), TERRA.darkened(0.12), 0.8)
	_box(root, Vector3(0, 5.85, -5.58), Vector3(7.6, 1.15, 0.18), TEAL_DARK, 0.55)
	_label3d(root, "مدرسة رفيق", Vector3(0, 5.88, -5.42), 92, Color(1.0, 0.90, 0.55), 0.0075)
	_label3d(root, "الشريحة الذهبية", Vector3(0, 4.95, -5.42), 54, GOLD, 0.006)
	# Windows with warm emissive glass and frames.
	for wx in [-10.5, -7.5, -4.2, 4.2, 7.5, 10.5]:
		_box(root, Vector3(wx, 3.6, -5.60), Vector3(1.9, 2.5, 0.14), trim, 0.5)
		var glass := _box(root, Vector3(wx, 3.6, -5.52), Vector3(1.62, 2.22, 0.08), Color(0.62, 0.84, 0.95), 0.25)
		glass.material_override = _mat(Color(0.35, 0.62, 0.82), 0.22, 0.30)
		_box(root, Vector3(wx, 3.6, -5.47), Vector3(0.08, 2.22, 0.05), CREAM, 0.5)
		_box(root, Vector3(wx, 3.6, -5.47), Vector3(1.62, 0.08, 0.05), CREAM, 0.5)
		_box(root, Vector3(wx, 2.22, -5.45), Vector3(2.1, 0.16, 0.35), TERRA, 0.7)
	# Door frame, awning, columns and steps.
	_box(root, Vector3(-0.95, 1.55, -5.62), Vector3(0.22, 3.1, 0.3), WOOD.darkened(0.1), 0.6)
	_box(root, Vector3(0.95, 1.55, -5.62), Vector3(0.22, 3.1, 0.3), WOOD.darkened(0.1), 0.6)
	_box(root, Vector3(0, 3.12, -5.62), Vector3(2.12, 0.24, 0.3), WOOD.darkened(0.1), 0.6)
	var awning := _box(root, Vector3(0, 3.55, -4.95), Vector3(3.6, 0.14, 1.7), TERRA, 0.75)
	awning.rotation.x = deg_to_rad(14.0)
	for cx in [-1.65, 1.65]:
		_cylinder(root, Vector3(cx, 1.65, -4.35), 0.17, 3.3, CREAM, 0.6)
		_box(root, Vector3(cx, 3.36, -4.35), Vector3(0.52, 0.18, 0.52), GOLD, 0.5)
		_collider(Vector3(cx, 1.65, -4.35), Vector3(0.4, 3.3, 0.4))
	_box(root, Vector3(0, 0.09, -4.9), Vector3(3.2, 0.18, 1.5), SAND.darkened(0.08), 0.85)
	_box(root, Vector3(0, 0.05, -4.05), Vector3(3.8, 0.1, 0.8), SAND.darkened(0.14), 0.85)
	# The classroom door itself, hinged so it swings open as you approach.
	_door_hinge = Node3D.new()
	_door_hinge.position = Vector3(-0.82, 0, -5.95)
	root.add_child(_door_hinge)
	var door := _box(_door_hinge, Vector3(0.82, 1.45, 0), Vector3(1.64, 2.9, 0.14), TEAL, 0.55)
	door.name = "ClassroomDoor"
	_box(_door_hinge, Vector3(0.82, 2.05, 0.10), Vector3(1.05, 1.15, 0.06), Color(0.70, 0.88, 0.96), 0.3, 0.35)
	_box(_door_hinge, Vector3(0.82, 0.72, 0.10), Vector3(1.15, 0.95, 0.05), TEAL_DARK, 0.6)
	_sphere(_door_hinge, Vector3(1.42, 1.42, 0.16), 0.085, GOLD, Vector3.ONE, 0.35)
	_label3d(_door_hinge, "فصلي", Vector3(0.82, 2.78, 0.22), 46, Color.WHITE, 0.005)

	# Classroom interior glimpsed (and walkable) through the door.
	_box(root, Vector3(0, -0.03, -9.8), Vector3(11, 0.1, 7.2), WOOD.lightened(0.28), 0.8)
	_box(root, Vector3(0, 3.0, -13.4), Vector3(11, 6.0, 0.6), CREAM.darkened(0.04), 0.9)
	_box(root, Vector3(-5.5, 3.0, -9.8), Vector3(0.6, 6.0, 7.2), CREAM.darkened(0.07), 0.9)
	_box(root, Vector3(5.5, 3.0, -9.8), Vector3(0.6, 6.0, 7.2), CREAM.darkened(0.07), 0.9)
	_collider(Vector3(0, 3.0, -13.4), Vector3(11, 6.0, 0.7))
	_collider(Vector3(-5.5, 3.0, -9.8), Vector3(0.7, 6.0, 7.2))
	_collider(Vector3(5.5, 3.0, -9.8), Vector3(0.7, 6.0, 7.2))
	_box(root, Vector3(0, 2.7, -13.05), Vector3(6.4, 2.7, 0.14), TEAL_DARK, 0.55)
	_label3d(root, "أهلًا بيك في فصلك", Vector3(0, 2.95, -12.9), 64, Color(0.95, 0.99, 0.94), 0.007)
	_label3d(root, "صلّح غلطة من دفترك… وازرع شجرتك", Vector3(0, 2.25, -12.9), 44, GOLD, 0.006)
	for dx in [-2.6, 0.0, 2.6]:
		for dz in [-10.6, -8.9]:
			_box(root, Vector3(dx, 0.72, dz), Vector3(1.5, 0.1, 0.8), WOOD, 0.6)
			_box(root, Vector3(dx, 0.36, dz), Vector3(1.3, 0.72, 0.62), WOOD.darkened(0.12), 0.7)
			_box(root, Vector3(dx, 0.45, dz + 0.72), Vector3(0.85, 0.09, 0.45), TERRA, 0.7)
	var warm := OmniLight3D.new()
	warm.position = Vector3(0, 3.6, -9.6)
	warm.light_color = Color(1.0, 0.88, 0.70)
	warm.light_energy = 0.85
	warm.omni_range = 9.0
	root.add_child(warm)


func _build_grove() -> void:
	_grove = Node3D.new()
	add_child(_grove)
	_box(_grove, Vector3(-11.2, 0.10, -3.4), Vector3(5.6, 0.22, 0.9), WOOD, 0.65)
	_label3d(_grove, "حديقة أشجاري", Vector3(-11.2, 0.85, -3.4), 58, Color.WHITE, 0.0065)
	for px in [-13.6, -8.8]:
		_cylinder(_grove, Vector3(px, 0.45, -3.4), 0.09, 0.9, WOOD.darkened(0.15), 0.65)


func _tree_slot(index: int) -> Vector3:
	var col := index % 3
	var row := index / 3
	return Vector3(-13.1 + col * 1.9, 0.0, -0.8 + row * 2.15)


func _make_tree(parent: Node3D, pos: Vector3, s: float, leaf: Color) -> Node3D:
	var tree := Node3D.new()
	tree.position = pos
	parent.add_child(tree)
	_cylinder(tree, Vector3(0, 0.75 * s, 0), 0.17 * s, 1.5 * s, WOOD.darkened(0.08), 0.8)
	_cylinder(tree, Vector3(0, 0.10, 0), 0.55 * s, 0.2, Color(0.45, 0.32, 0.20), 0.95)
	var blobs := [
		[Vector3(0, 2.05, 0), 1.05], [Vector3(0.72, 1.68, 0.18), 0.72],
		[Vector3(-0.72, 1.72, -0.12), 0.76], [Vector3(0.12, 2.62, -0.25), 0.78],
		[Vector3(-0.3, 1.55, 0.55), 0.62],
	]
	for i in range(blobs.size()):
		var c := leaf.lerp(GRASS, float(i) * 0.16)
		_sphere(tree, blobs[i][0] * s, float(blobs[i][1]) * s, c, Vector3(1.0, 0.92, 1.0), 0.92)
	# Golden fruit dots: the reward you can see.
	var rng := RandomNumberGenerator.new()
	rng.seed = int(pos.x * 100.0 + pos.z * 37.0) + 5000
	for i in range(7):
		var a := rng.randf() * TAU
		var fp := Vector3(cos(a) * 0.95, rng.randf_range(1.5, 2.5), sin(a) * 0.95) * s
		var fruit := _sphere(tree, fp, 0.11 * s, GOLD, Vector3.ONE, 0.35)
		fruit.material_override = _mat(GOLD, 0.35, 0.7)
	return tree


func _render_trees(animate_newest: bool = false) -> void:
	var shown: int = mini(_trees.size(), 24)
	for i in range(shown):
		var qid := str(_trees[i].get("questionId", i))
		if _tree_nodes.has(qid):
			continue
		var tree := _make_tree(_grove, _tree_slot(i), 0.92, GRASS_DARK)
		var label_text := "شجرة " + (_student_name if _student_name != "" else "البطل")
		_label3d(tree, label_text, Vector3(0, 3.35, 0), 40, Color(1.0, 0.94, 0.70), 0.0052)
		_tree_nodes[qid] = tree
		if animate_newest and i == shown - 1:
			tree.scale = Vector3.ONE * 0.05
			var tween := create_tween()
			tween.tween_property(tree, "scale", Vector3.ONE * 1.12, 0.85).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
			tween.tween_property(tree, "scale", Vector3.ONE, 0.3)
			_burst(tree.global_position + Vector3(0, 2.2, 0))


func _build_npcs() -> void:
	var specs := [
		["أستاذ كريم", Vector3(2.7, 0, -3.2), "male", TEAL, GOLD, 1.0],
		["أستاذة سلمى", Vector3(-4.8, 0, 4.2), "female", Color(0.55, 0.35, 0.75), GOLD, 1.0],
		["نورة", Vector3(5.2, 0, 6.2), "female", Color(0.92, 0.50, 0.62), TEAL, 0.86],
		["يوسف", Vector3(-6.2, 0, -0.6), "male", Color(0.30, 0.52, 0.92), GOLD, 0.88],
		["مريم", Vector3(7.4, 0, -1.8), "female", Color(0.95, 0.62, 0.25), TEAL_DARK, 0.86],
	]
	for i in range(specs.size()):
		var npc := TeacherNPC.new()
		npc.position = specs[i][1]
		npc.rotation.y = PI
		add_child(npc)
		npc.build(specs[i][0], i, specs[i][2], specs[i][3], specs[i][4], _bold)
		npc.scale = Vector3.ONE * float(specs[i][5])
		if i > 0:
			npc.set_labels_visible(true)
		_npcs.append(npc)


func _build_confetti() -> void:
	_confetti = CPUParticles3D.new()
	_confetti.amount = 90
	_confetti.lifetime = 1.5
	_confetti.one_shot = true
	_confetti.explosiveness = 0.92
	_confetti.direction = Vector3(0, 1, 0)
	_confetti.spread = 42.0
	_confetti.initial_velocity_min = 3.2
	_confetti.initial_velocity_max = 6.0
	_confetti.gravity = Vector3(0, -6.5, 0)
	_confetti.scale_amount_min = 0.05
	_confetti.scale_amount_max = 0.11
	_confetti.color_ramp = _confetti_ramp()
	var quad := QuadMesh.new()
	quad.size = Vector2(0.14, 0.2)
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
	g.add_point(0.65, TERRA.lightened(0.2))
	g.set_color(1, Color(0.95, 0.55, 0.75))
	return g


func _burst(pos: Vector3) -> void:
	_confetti.global_position = pos
	_confetti.restart()
	_confetti.emitting = true


# ------------------------------------------------------------------ HUD

func _style(bg: Color, radius: int = 18, border: Color = Color(0, 0, 0, 0), border_w: int = 0) -> StyleBoxFlat:
	var s := StyleBoxFlat.new()
	s.bg_color = bg
	s.corner_radius_top_left = radius
	s.corner_radius_top_right = radius
	s.corner_radius_bottom_left = radius
	s.corner_radius_bottom_right = radius
	s.content_margin_left = 18
	s.content_margin_right = 18
	s.content_margin_top = 14
	s.content_margin_bottom = 14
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


func _hud_button(text: String, bg: Color, fg: Color, size_px: int = 22) -> Button:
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
	b.custom_minimum_size = Vector2(0, 56)
	return b


func _build_hud() -> void:
	var layer := CanvasLayer.new()
	add_child(layer)

	# Top objective bar.
	var top := PanelContainer.new()
	top.set_anchors_preset(Control.PRESET_TOP_WIDE)
	top.offset_left = 12
	top.offset_right = -12
	top.offset_top = 10
	top.add_theme_stylebox_override("panel", _style(Color(0.04, 0.24, 0.21, 0.88), 20))
	layer.add_child(top)
	var top_box := VBoxContainer.new()
	top_box.add_theme_constant_override("separation", 2)
	top.add_child(top_box)
	_objective_label = _hud_label("بنجهّز مدرستك…", 25, Color.WHITE, true)
	_objective_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	top_box.add_child(_objective_label)
	_status_label = _hud_label("", 19, Color(1.0, 0.90, 0.60))
	_status_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	top_box.add_child(_status_label)

	_fps_label = _hud_label("", 16, TEAL_DARK, true)
	_fps_label.set_anchors_preset(Control.PRESET_TOP_LEFT)
	_fps_label.offset_left = 14
	_fps_label.offset_top = 104
	_fps_label.custom_minimum_size = Vector2(240, 28)
	_fps_label.autowrap_mode = TextServer.AUTOWRAP_OFF
	layer.add_child(_fps_label)

	# Version switch + exit + quality (top-left under the bar).
	var switch_box := VBoxContainer.new()
	switch_box.set_anchors_preset(Control.PRESET_TOP_LEFT)
	switch_box.offset_left = 12
	switch_box.offset_top = 138
	switch_box.add_theme_constant_override("separation", 8)
	layer.add_child(switch_box)
	var old_btn := _hud_button("المدرسة القديمة", Color(1, 1, 1, 0.92), TEAL_DARK, 19)
	old_btn.custom_minimum_size = Vector2(168, 48)
	old_btn.pressed.connect(func() -> void: _open_url("/game3d/"))
	switch_box.add_child(old_btn)
	var exit_btn := _hud_button("ارجع لرفيق", Color(1, 1, 1, 0.92), TEAL_DARK, 19)
	exit_btn.custom_minimum_size = Vector2(168, 48)
	exit_btn.pressed.connect(func() -> void: _open_url("/"))
	switch_box.add_child(exit_btn)
	var quality_btn := _hud_button("الجودة: متوسطة", Color(1, 1, 1, 0.92), TEAL_DARK, 19)
	quality_btn.custom_minimum_size = Vector2(168, 48)
	quality_btn.pressed.connect(func() -> void:
		var next_q := (_settings.quality + 1) % 3
		_settings.set_quality(next_q, true)
		_apply_env_quality()
		quality_btn.text = "الجودة: " + ["منخفضة", "متوسطة", "عالية"][next_q])
	switch_box.add_child(quality_btn)
	quality_btn.text = "الجودة: " + ["منخفضة", "متوسطة", "عالية"][_settings.quality]

	# Interact button (bottom-right, big touch target).
	_interact_btn = _hud_button("ابدأ المهمة", GOLD, INK, 26)
	_interact_btn.set_anchors_preset(Control.PRESET_BOTTOM_RIGHT)
	_interact_btn.offset_left = -252
	_interact_btn.offset_right = -18
	_interact_btn.offset_top = -104
	_interact_btn.offset_bottom = -28
	_interact_btn.visible = false
	_interact_btn.pressed.connect(_try_interact)
	layer.add_child(_interact_btn)

	# Virtual joystick visuals (bottom-left).
	_joy_base = Panel.new()
	_joy_base.custom_minimum_size = Vector2(132, 132)
	_joy_base.set_anchors_preset(Control.PRESET_BOTTOM_LEFT)
	_joy_base.offset_left = 22
	_joy_base.offset_top = -166
	_joy_base.offset_right = 154
	_joy_base.offset_bottom = -34
	_joy_base.add_theme_stylebox_override("panel", _style(Color(1, 1, 1, 0.20), 66, Color(1, 1, 1, 0.45), 2))
	_joy_base.mouse_filter = Control.MOUSE_FILTER_IGNORE
	layer.add_child(_joy_base)
	_joy_knob = Panel.new()
	_joy_knob.set_anchors_preset(Control.PRESET_BOTTOM_LEFT)
	_joy_knob.offset_left = 62
	_joy_knob.offset_top = -126
	_joy_knob.offset_right = 114
	_joy_knob.offset_bottom = -74
	_joy_knob.add_theme_stylebox_override("panel", _style(Color(1, 1, 1, 0.55), 26))
	_joy_knob.mouse_filter = Control.MOUSE_FILTER_IGNORE
	layer.add_child(_joy_knob)

	_toast_label = _hud_label("", 23, Color.WHITE, true)
	_toast_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_toast_label.set_anchors_preset(Control.PRESET_CENTER_BOTTOM)
	_toast_label.offset_left = -340
	_toast_label.offset_right = 340
	_toast_label.offset_top = -190
	_toast_label.offset_bottom = -140
	_toast_label.add_theme_color_override("font_shadow_color", Color(0, 0, 0, 0.65))
	_toast_label.add_theme_constant_override("shadow_offset_x", 2)
	_toast_label.add_theme_constant_override("shadow_offset_y", 2)
	layer.add_child(_toast_label)

	_build_start_overlay(layer)
	_build_mission_panel(layer)


func _centered_panel(layer: CanvasLayer, width: float, height: float = 500.0) -> PanelContainer:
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
	_start_overlay = _centered_panel(layer, 620)
	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", 14)
	box.alignment = BoxContainer.ALIGNMENT_CENTER
	_start_overlay.add_child(box)
	_start_title = _hud_label("مدرسة رفيق — الشريحة الذهبية", 38, TEAL_DARK, true)
	_start_title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	box.add_child(_start_title)
	_start_body = _hud_label("اتمشّى في الساحة، وروح لأستاذ كريم عند باب الفصل.\nصلّح غلطة من دفتر أخطائك… وازرع شجرة باسمك تفضل موجودة كل ما ترجع!", 24, INK)
	_start_body.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	box.add_child(_start_body)
	var hint := _hud_label("المشي: الأسهم أو WASD أو عصاية اللمس — الكاميرا: اسحب الشاشة", 19, Color(0.36, 0.40, 0.44))
	hint.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	box.add_child(hint)
	_start_btn = _hud_button("ابدأ الاستكشاف", TEAL, Color.WHITE, 28)
	_start_btn.custom_minimum_size = Vector2(0, 68)
	_start_btn.pressed.connect(_on_start_pressed)
	box.add_child(_start_btn)
	var old_link := _hud_button("أو العب في المدرسة القديمة", Color(0.93, 0.95, 0.94), TEAL_DARK, 21)
	old_link.pressed.connect(func() -> void: _open_url("/game3d/"))
	box.add_child(old_link)


func _build_mission_panel(layer: CanvasLayer) -> void:
	_mission_panel = _centered_panel(layer, 680, 632)
	_mission_panel.visible = false
	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", 12)
	_mission_panel.add_child(box)
	_mission_title = _hud_label("مهمة الشجرة", 30, TEAL_DARK, true)
	_mission_title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	box.add_child(_mission_title)
	_mission_prompt = _hud_label("", 25, INK, true)
	_mission_prompt.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	box.add_child(_mission_prompt)
	_options_box = VBoxContainer.new()
	_options_box.add_theme_constant_override("separation", 10)
	box.add_child(_options_box)
	_feedback_label = _hud_label("", 21, TEAL_DARK)
	_feedback_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	box.add_child(_feedback_label)
	_mission_close_btn = _hud_button("إغلاق", Color(0.93, 0.95, 0.94), TEAL_DARK, 22)
	_mission_close_btn.pressed.connect(_close_mission)
	box.add_child(_mission_close_btn)


func _show_toast(text: String) -> void:
	_toast_label.text = text
	_toast_time = 3.2


func _open_url(url: String) -> void:
	if OS.has_feature("web"):
		JavaScriptBridge.eval("window.location.href = %s;" % JSON.stringify(url), true)
	else:
		OS.shell_open("https://study.claimer.cc" + url)


# ------------------------------------------------------------------ flow

func _fetch_golden() -> void:
	_api.fetch_golden(func(status: int, body: Dictionary) -> void:
		_loaded = true
		if status == 401 or bool(body.get("loginRequired", false)):
			_login_required = true
			_objective_label.text = "سجّل دخولك في رفيق الأول عشان مهمتك وشجرتك يتحفظوا باسمك"
			_start_body.text = "الشريحة الذهبية محتاجة دخول الطالب في رفيق، عشان الغلطة من دفترك والشجرة باسمك."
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
		_trees = body.get("trees", [])
		var mission: Variant = body.get("mission", null)
		_mission = mission if typeof(mission) == TYPE_DICTIONARY else {}
		_render_trees(false)
		_refresh_objective()
		_publish_qa_state())


func _refresh_objective() -> void:
	var trees_text := "أشجارك: %d" % _trees.size()
	_status_label.text = "%s   •   XP: %d   •   %s" % [_student_name, _xp_total, trees_text]
	if not _mission.is_empty():
		var subject := str(_mission.get("subjectName", ""))
		_objective_label.text = "روح لأستاذ كريم عند باب الفصل وصلّح غلطة%s وازرع شجرتك" % ((" في " + subject) if subject != "" else "")
	else:
		_objective_label.text = "دفتر أخطائك نضيف! اتمشّى في ساحتك وشوف أشجارك"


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
	_show_toast("أهلًا بيك يا %s! روح لباب الفصل" % (_student_name if _student_name != "" else "بطل"))
	_publish_qa_state()


func _near_mission_spot() -> bool:
	var p := _player.global_position
	return p.distance_to(Vector3(2.7, 0, -3.2)) < 3.4 or p.distance_to(Vector3(0, 0, -4.6)) < 3.0


func _try_interact() -> void:
	if not _started or _panel_open or _submitting:
		return
	if not _near_mission_spot():
		return
	_audio.unlock()
	if _mission.is_empty():
		_audio.play_correct()
		_player.celebrate()
		_show_toast("برافو! دفتر أخطائك نضيف، ومفيش مهمة النهاردة")
		return
	_open_mission()


func _open_mission() -> void:
	_panel_open = true
	_player.input_enabled = false
	_player.virtual_move = Vector2.ZERO
	var q: Dictionary = _mission.get("question", {})
	var subject := str(_mission.get("subjectName", ""))
	var pending := int(_mission.get("pendingPoints", 0))
	_mission_title.text = "مهمة الشجرة" + ((" — " + subject) if subject != "" else "")
	_mission_prompt.text = str(q.get("prompt", ""))
	_feedback_label.text = ("صلّحها وترجع لك %d نقط + XP وتزرع شجرتك" % pending) if pending > 0 else "صلّحها وازرع شجرتك باسمك"
	_mission_close_btn.text = "إغلاق"
	for child in _options_box.get_children():
		child.queue_free()
	var options: Array = q.get("options", [])
	for opt in options:
		var choice := str(opt)
		var btn := _hud_button(choice, Color(0.94, 0.97, 0.96), INK, 24)
		btn.custom_minimum_size = Vector2(0, 50)
		btn.pressed.connect(func() -> void: _submit_choice(choice))
		_options_box.add_child(btn)
	_mission_panel.visible = true
	_audio.play_click()
	_publish_qa_state()


func _close_mission() -> void:
	_panel_open = false
	_mission_panel.visible = false
	if _started:
		_player.input_enabled = true
	_publish_qa_state()


func _submit_choice(choice: String) -> void:
	if _submitting or not _panel_open:
		return
	_submitting = true
	_last_result = "submitting"
	for child in _options_box.get_children():
		(child as Button).disabled = true
	_feedback_label.text = "بنصحّح إجابتك…"
	var q: Dictionary = _mission.get("question", {})
	_api.submit_golden_answer(str(q.get("questionId", "")), choice, func(status: int, body: Dictionary) -> void:
		_submitting = false
		if status != 200:
			_last_result = "error"
			_feedback_label.text = str(body.get("error", "حصلت مشكلة في الاتصال… حاول تاني"))
			for child in _options_box.get_children():
				(child as Button).disabled = false
			_publish_qa_state()
			return
		var correct := bool(body.get("correct", false))
		_xp_total = int(body.get("xpTotal", _xp_total))
		var trees: Variant = body.get("trees", null)
		if typeof(trees) == TYPE_ARRAY:
			_trees = trees
		var explanation := str(body.get("explanation", ""))
		if correct:
			_last_result = "correct"
			_audio.play_celebration()
			_player.celebrate()
			_render_trees(true)
			_burst(_player.global_position + Vector3(0, 2.0, 0))
			var xp := int(body.get("xpEarned", 0))
			var recovered := int(body.get("recoveredPoints", 0))
			var reward := ""
			if xp > 0:
				reward += " +%d XP" % xp
			if recovered > 0:
				reward += " ورجعت لك %d نقط" % recovered
			_feedback_label.text = "أحسنت! زرعت شجرة باسمك في حديقة أشجارك%s\n%s" % [reward, explanation]
			_mission_close_btn.text = "شوف شجرتك"
			var next_mission: Variant = body.get("nextMission", null)
			_mission = next_mission if typeof(next_mission) == TYPE_DICTIONARY else {}
		else:
			_last_result = "wrong"
			_audio.play_wrong()
			_feedback_label.text = "محاولة جميلة! الإجابة الصح: %s\n%s" % [str(body.get("correctAnswer", "")), explanation]
			_mission_close_btn.text = "حاول تاني"
		_refresh_objective()
		_publish_qa_state())


# ------------------------------------------------------------------ input / loop

func _unhandled_input(event: InputEvent) -> void:
	if not _started or _panel_open:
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
			_joy_knob.offset_left = 62 + delta.x
			_joy_knob.offset_right = 114 + delta.x
			_joy_knob.offset_top = -126 + delta.y
			_joy_knob.offset_bottom = -74 + delta.y
		elif drag.index == _cam_touch_id:
			_player.add_orbit_delta(drag.relative.x, drag.relative.y)


func _reset_joy_knob() -> void:
	_joy_knob.offset_left = 62
	_joy_knob.offset_right = 114
	_joy_knob.offset_top = -126
	_joy_knob.offset_bottom = -74


func _process(delta: float) -> void:
	_time += delta
	if _toast_time > 0.0:
		_toast_time -= delta
		if _toast_time <= 0.0:
			_toast_label.text = ""
	if _player:
		for npc in _npcs:
			npc.update_npc(_player.global_position, delta)
		# Classroom door swings open as the student approaches.
		var near_door := _player.global_position.distance_to(Vector3(0, 0, -5.2)) < 3.1
		var target := 1.0 if near_door else 0.0
		_door_open_amount = move_toward(_door_open_amount, target, delta * 1.8)
		if _door_hinge:
			_door_hinge.rotation.y = -_door_open_amount * deg_to_rad(102.0)
		if near_door and not _door_was_open and _started:
			_audio.play_door()
		_door_was_open = near_door
		_interact_btn.visible = _started and not _panel_open and _near_mission_spot()
		_interact_btn.text = "ابدأ المهمة" if not _mission.is_empty() else "كلّم أستاذ كريم"
	if _fps_label:
		_fps_label.text = "FPS %d • %s" % [Engine.get_frames_per_second(), ["منخفضة", "متوسطة", "عالية"][_settings.quality if _settings else 1]]
	_qa_timer += delta
	if _qa_timer > 0.5:
		_qa_timer = 0.0
		_publish_qa_state()


func _publish_qa_state() -> void:
	if not OS.has_feature("web"):
		return
	var state := {
		"ready": _loaded,
		"started": _started,
		"student": _student_name,
		"trees": _trees.size(),
		"treeNodes": _tree_nodes.size(),
		"npcCount": _npcs.size(),
		"missionQuestionId": str(_mission.get("question", {}).get("questionId", "")) if not _mission.is_empty() else "",
		"panelOpen": _panel_open,
		"lastResult": _last_result,
		"loginRequired": _login_required,
		"doorOpen": _door_open_amount,
		"fps": Engine.get_frames_per_second(),
		"quality": _settings.quality if _settings else -1,
		"player": {
			"x": _player.global_position.x if _player else 0.0,
			"z": _player.global_position.z if _player else 0.0,
		},
	}
	JavaScriptBridge.eval("window.__rafiqGoldenState = %s;" % JSON.stringify(state), true)
