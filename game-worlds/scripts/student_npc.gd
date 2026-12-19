extends Node3D
class_name StudentNPC

## Real sibling student in the courtyard (phase 2): built from the server
## family payload (first name, gender, age band, appearance, level) with
## the shared CharacterBuilder. Roams/waves like the old classmates did.
## Interface mirrors TeacherNPC (set_walking / update_npc / labels) so the
## courtyard update loop treats both the same.

var student_name: String = ""
var gender: String = ""
var age_band: String = "medium"
var level: int = 1
var appearance: Dictionary = {}

var _body_root: Node3D
var _left_leg: Node3D
var _right_leg: Node3D
var _left_arm: Node3D
var _right_arm: Node3D
var _name_label: Label3D
var _level_label: Label3D
var _time: float = 0.0
var _walk_phase: float = 0.0
var _base_yaw: float = 0.0
var _is_walking: bool = false
var _labels_enabled: bool = true
var _label_fade_start: float = 10.5
var _label_max_dist: float = 16.0


func build(data: Dictionary, font: Font) -> void:
	student_name = str(data.get("name", "طالب"))
	gender = str(data.get("gender", ""))
	age_band = str(data.get("ageBand", "medium"))
	level = int(data.get("level", 1))
	appearance = AppearanceCatalog.resolve(data.get("appearance", {}), gender)
	_base_yaw = rotation.y

	var shadow := _make_contact_shadow(0.40)
	shadow.position = Vector3(0.0, 0.015, 0.0)
	add_child(shadow)

	_body_root = Node3D.new()
	add_child(_body_root)
	var parts := CharacterBuilder.build(_body_root, gender, appearance)
	_left_leg = parts["left_leg"]
	_right_leg = parts["right_leg"]
	_left_arm = parts["left_arm"]
	_right_arm = parts["right_arm"]

	# Size by age band (small/medium/large) — never an exact age.
	scale = Vector3.ONE * AppearanceCatalog.scale_for_age_band(age_band)

	# Collision so the player does not walk through a sibling
	var col_body := StaticBody3D.new()
	var col_shape := CollisionShape3D.new()
	var cyl := CylinderShape3D.new()
	cyl.radius = 0.38
	cyl.height = 1.6
	col_shape.shape = cyl
	col_shape.position = Vector3(0.0, 0.8, 0.0)
	col_body.add_child(col_shape)
	add_child(col_body)

	_name_label = _make_label(student_name, font, 52, Color(1.0, 0.99, 0.94), 1.92)
	_level_label = _make_label("مستوى %d" % level, font, 38, Color(1.0, 0.87, 0.35), 1.74)


func _make_label(text: String, font: Font, size_px: int, color: Color, y: float) -> Label3D:
	var l := Label3D.new()
	l.text = text
	l.font = font
	l.font_size = size_px
	l.pixel_size = 0.0054
	l.outline_size = 14
	l.modulate = color
	l.outline_modulate = Color(0.03, 0.11, 0.11, 0.98)
	l.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	l.shaded = false
	l.text_direction = TextServer.DIRECTION_RTL
	l.language = "ar"
	l.position = Vector3(0.0, y, 0.0)
	add_child(l)
	return l


func set_labels_visible(vis: bool) -> void:
	_labels_enabled = vis
	if _name_label:
		_name_label.visible = vis
	if _level_label:
		_level_label.visible = vis


func set_label_fade_range(start: float, max_dist: float) -> void:
	_label_fade_start = start
	_label_max_dist = max_dist


func set_walking(walking: bool) -> void:
	_is_walking = walking


func update_npc(player_pos: Vector3, delta: float) -> void:
	_time += delta
	var dist := Vector2(global_position.x - player_pos.x, global_position.z - player_pos.z).length()

	# Label fade with distance (same rule as teachers)
	if _labels_enabled and _name_label:
		var alpha := 1.0
		if dist > _label_fade_start:
			alpha = clampf(1.0 - (dist - _label_fade_start) / maxf(0.1, _label_max_dist - _label_fade_start), 0.0, 1.0)
		_name_label.modulate.a = alpha
		_name_label.visible = alpha > 0.02
		if _level_label:
			_level_label.modulate.a = alpha
			_level_label.visible = alpha > 0.02

	if _is_walking:
		_walk_phase += delta * 8.0
		var swing := sin(_walk_phase) * 0.46
		_left_leg.rotation.x = swing
		_right_leg.rotation.x = -swing
		_left_arm.rotation.x = -swing * 0.8
		_right_arm.rotation.x = swing * 0.8
		_right_arm.rotation.z = 0.0
		_body_root.position.y = absf(cos(_walk_phase)) * 0.045
		return

	# Idle: gentle bob, face + wave at the player when close
	var settle := minf(1.0, delta * 8.0)
	_left_leg.rotation.x = lerpf(_left_leg.rotation.x, 0.0, settle)
	_right_leg.rotation.x = lerpf(_right_leg.rotation.x, 0.0, settle)
	_left_arm.rotation.x = lerpf(_left_arm.rotation.x, sin(_time * 2.2) * 0.06, settle)
	_body_root.position.y = sin(_time * 2.4) * 0.014
	if dist < 3.8:
		var to_p := player_pos - global_position
		var target_yaw := atan2(to_p.x, to_p.z)
		rotation.y = lerp_angle(rotation.y, target_yaw, minf(1.0, delta * 6.0))
		_right_arm.rotation.z = lerpf(_right_arm.rotation.z, 2.45 + sin(_time * 7.0) * 0.35, minf(1.0, delta * 10.0))
		_right_arm.rotation.x = lerpf(_right_arm.rotation.x, -0.2, settle)
	else:
		rotation.y = lerp_angle(rotation.y, _base_yaw, minf(1.0, delta * 3.0))
		_right_arm.rotation.z = lerpf(_right_arm.rotation.z, 0.0, settle)
		_right_arm.rotation.x = lerpf(_right_arm.rotation.x, -sin(_time * 2.2) * 0.06, settle)


func _make_contact_shadow(radius: float) -> MeshInstance3D:
	var img := Image.create(32, 32, false, Image.FORMAT_RGBA8)
	for y in range(32):
		for x in range(32):
			var dx := (float(x) + 0.5) / 16.0 - 1.0
			var dy := (float(y) + 0.5) / 16.0 - 1.0
			var d := sqrt(dx * dx + dy * dy)
			var a := clampf(1.0 - d, 0.0, 1.0)
			a = a * a * 0.38
			img.set_pixel(x, y, Color(0.05, 0.08, 0.08, a))
	var tex := ImageTexture.create_from_image(img)
	var mat := StandardMaterial3D.new()
	mat.albedo_texture = tex
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mat.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
	var mi := MeshInstance3D.new()
	var pm := PlaneMesh.new()
	pm.size = Vector2(radius * 2.0, radius * 2.0)
	mi.mesh = pm
	mi.material_override = mat
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	return mi
