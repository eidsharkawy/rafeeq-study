extends Node3D
class_name TeacherNPC

## Distinct stylized 3D Teacher NPC with gentle idle animation, wave when player is close,
## smooth turn-to-face-player, clean outlined Arabic name label, and floating golden "!" Label3D.

var teacher_name: String = "المعلم"
var classroom_index: int = 0
var subject_id: String = ""
var subject_name: String = ""

var _body_root: Node3D
var _head: Node3D
var _right_arm: Node3D
var _left_arm: Node3D
var _left_leg: Node3D
var _right_leg: Node3D
var _marker_label: Label3D
var _name_label: Label3D
var _time: float = 0.0
var _walk_phase: float = 0.0
var _base_yaw: float = 0.0
var _is_walking: bool = false
var _labels_enabled: bool = true
var _marker_enabled: bool = true
var _label_fade_start: float = 13.0
var _label_max_dist: float = 19.0


func build(
	t_name: String,
	room_idx: int,
	style: String,
	coat_color: Color,
	accent_color: Color,
	font: Font
) -> void:
	teacher_name = t_name
	classroom_index = room_idx
	_base_yaw = rotation.y

	# Soft contact shadow disc grounding the teacher on the classroom floor
	var shadow := _make_contact_shadow(0.46)
	shadow.position = Vector3(0.0, 0.015, 0.0)
	add_child(shadow)

	_body_root = Node3D.new()
	add_child(_body_root)

	var skin_tones := [
		Color(0.95, 0.78, 0.64),
		Color(0.91, 0.73, 0.58),
		Color(0.86, 0.67, 0.51),
		Color(0.96, 0.81, 0.69),
	]
	var hair_tones := [
		Color(0.14, 0.10, 0.07),
		Color(0.24, 0.16, 0.10),
		Color(0.10, 0.09, 0.11),
		Color(0.32, 0.22, 0.14),
	]
	var pants_tones := [
		Color(0.16, 0.23, 0.35),
		Color(0.22, 0.24, 0.29),
		Color(0.26, 0.20, 0.17),
		Color(0.14, 0.26, 0.28),
	]
	var v_idx := absi(room_idx)
	var skin_mat := _mat(skin_tones[v_idx % skin_tones.size()], 0.58, 0.22)
	var coat_mat := _mat(coat_color, 0.50, 0.36)
	var shirt_mat := _mat(Color(0.97, 0.96, 0.93), 0.62, 0.18)
	var pants_mat := _mat(pants_tones[v_idx % pants_tones.size()], 0.64, 0.24)
	var shoe_mat := _mat(Color(0.24, 0.17, 0.12), 0.42, 0.22)
	var hair_mat := _mat(hair_tones[v_idx % hair_tones.size()], 0.54, 0.32)
	var accent_mat := _mat(accent_color, 0.40, 0.35)
	var eye_mat := _mat(Color(0.08, 0.09, 0.12), 0.15, 0.0)
	var white_mat := _mat(Color(1.0, 1.0, 1.0), 0.20, 0.0)

	# Pivoted legs for smooth walk animation
	_left_leg = Node3D.new()
	_left_leg.position = Vector3(-0.135, 0.68, 0.0)
	_body_root.add_child(_left_leg)
	var l_leg_m := _capsule(0.09, 0.62, pants_mat)
	l_leg_m.position = Vector3(0.0, -0.28, 0.0)
	_left_leg.add_child(l_leg_m)
	var l_shoe := _box(Vector3(0.16, 0.10, 0.26), shoe_mat)
	l_shoe.position = Vector3(0.0, -0.63, 0.04)
	_left_leg.add_child(l_shoe)

	_right_leg = Node3D.new()
	_right_leg.position = Vector3(0.135, 0.68, 0.0)
	_body_root.add_child(_right_leg)
	var r_leg_m := _capsule(0.09, 0.62, pants_mat)
	r_leg_m.position = Vector3(0.0, -0.28, 0.0)
	_right_leg.add_child(r_leg_m)
	var r_shoe := _box(Vector3(0.16, 0.10, 0.26), shoe_mat)
	r_shoe.position = Vector3(0.0, -0.63, 0.04)
	_right_leg.add_child(r_shoe)

	# Torso (jacket/cardigan + inner shirt)
	var torso := _capsule(0.23, 0.62, coat_mat)
	torso.position = Vector3(0.0, 0.99, 0.0)
	_body_root.add_child(torso)

	var shirt_front := _box(Vector3(0.18, 0.42, 0.12), shirt_mat)
	shirt_front.position = Vector3(0.0, 1.04, 0.17)
	_body_root.add_child(shirt_front)

	var tie_or_brooch := _box(Vector3(0.07, 0.24, 0.05), accent_mat)
	tie_or_brooch.position = Vector3(0.0, 1.00, 0.22)
	_body_root.add_child(tie_or_brooch)

	# Left arm (holding a bright notebook)
	_left_arm = Node3D.new()
	_left_arm.position = Vector3(-0.29, 1.20, 0.0)
	_body_root.add_child(_left_arm)
	var l_shoulder := _sphere(0.084, coat_mat)
	_left_arm.add_child(l_shoulder)
	var l_arm_mesh := _capsule(0.072, 0.44, coat_mat)
	l_arm_mesh.position = Vector3(0.0, -0.20, 0.04)
	l_arm_mesh.rotation_degrees.x = -24.0
	_left_arm.add_child(l_arm_mesh)
	var l_hand := _sphere(0.072, skin_mat)
	l_hand.position = Vector3(0.0, -0.40, 0.14)
	_left_arm.add_child(l_hand)
	var book := _box(Vector3(0.22, 0.28, 0.05), accent_mat)
	book.position = Vector3(0.05, -0.34, 0.24)
	book.rotation_degrees = Vector3(-18.0, 14.0, -10.0)
	_left_arm.add_child(book)

	# Right arm (waves warmly when student is nearby) — rounded shoulder joint prevents detachment
	_right_arm = Node3D.new()
	_right_arm.position = Vector3(0.24, 1.20, 0.0)
	_body_root.add_child(_right_arm)
	var r_shoulder := _sphere(0.088, coat_mat)
	_right_arm.add_child(r_shoulder)
	var r_arm_mesh := _capsule(0.072, 0.42, coat_mat)
	r_arm_mesh.position = Vector3(0.0, -0.18, 0.0)
	_right_arm.add_child(r_arm_mesh)
	var r_hand := _sphere(0.072, skin_mat)
	r_hand.position = Vector3(0.0, -0.39, 0.0)
	_right_arm.add_child(r_hand)

	# Head
	_head = Node3D.new()
	_head.position = Vector3(0.0, 1.50, 0.0)
	_body_root.add_child(_head)

	var head_mesh := _sphere(0.225, skin_mat)
	_head.add_child(head_mesh)

	# Friendly eyes + shine
	for ex in [-0.08, 0.08]:
		var eye := _sphere(0.030, eye_mat)
		eye.position = Vector3(ex, 0.028, 0.202)
		_head.add_child(eye)
		var glint := _sphere(0.011, white_mat)
		glint.position = Vector3(ex + 0.011, 0.040, 0.228)
		_head.add_child(glint)

	# Smile
	var smile_mat := _mat(Color(0.75, 0.32, 0.30), 0.5)
	var smile := _box(Vector3(0.095, 0.024, 0.03), smile_mat)
	smile.position = Vector3(0.0, -0.07, 0.212)
	_head.add_child(smile)

	if style == "male":
		var hair := _sphere(0.232, hair_mat)
		hair.position = Vector3(0.0, 0.052, -0.02)
		hair.scale = Vector3(1.02, 0.85, 1.02)
		_head.add_child(hair)

		var glass_frame := _mat(Color(0.20, 0.22, 0.28), 0.35)
		for gx in [-0.08, 0.08]:
			var ring := MeshInstance3D.new()
			var torus := TorusMesh.new()
			torus.inner_radius = 0.040
			torus.outer_radius = 0.053
			ring.mesh = torus
			ring.material_override = glass_frame
			ring.position = Vector3(gx, 0.028, 0.212)
			ring.rotation_degrees.x = 90.0
			_head.add_child(ring)
		var bridge := _box(Vector3(0.056, 0.014, 0.014), glass_frame)
		bridge.position = Vector3(0.0, 0.032, 0.218)
		_head.add_child(bridge)
	else:
		var hijab_mat := _mat(accent_color.lightened(0.08), 0.65)
		var wrap := _sphere(0.252, hijab_mat)
		wrap.position = Vector3(0.0, 0.02, -0.032)
		wrap.scale = Vector3(1.04, 1.04, 1.02)
		_head.add_child(wrap)
		var drape := _capsule(0.215, 0.28, hijab_mat)
		drape.position = Vector3(0.0, -0.21, -0.02)
		_head.add_child(drape)

	# Collision cylinder so player doesn't walk inside teacher
	var col_body := StaticBody3D.new()
	var col_shape := CollisionShape3D.new()
	var cyl := CylinderShape3D.new()
	cyl.radius = 0.42
	cyl.height = 1.8
	col_shape.shape = cyl
	col_shape.position = Vector3(0.0, 0.9, 0.0)
	col_body.add_child(col_shape)
	add_child(col_body)

	# Clean outlined Arabic name label above head (readable billboard, scales gently with distance)
	_name_label = Label3D.new()
	_name_label.text = teacher_name
	_name_label.font = font
	_name_label.font_size = 54
	_name_label.pixel_size = 0.0056
	_name_label.outline_size = 15
	_name_label.modulate = Color(1.0, 0.99, 0.94, 1.0)
	_name_label.outline_modulate = Color(0.03, 0.11, 0.11, 0.98)
	_name_label.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	_name_label.shaded = false
	_name_label.no_depth_test = false
	_name_label.text_direction = TextServer.DIRECTION_RTL
	_name_label.language = "ar"
	_name_label.position = Vector3(0.0, 2.18, 0.0)
	add_child(_name_label)

	# Clean floating golden "!" Label3D with crisp dark outline
	_marker_label = Label3D.new()
	_marker_label.text = "!"
	_marker_label.font = font
	_marker_label.font_size = 86
	_marker_label.pixel_size = 0.0058
	_marker_label.modulate = Color(1.0, 0.84, 0.12, 1.0)
	_marker_label.outline_size = 16
	_marker_label.outline_modulate = Color(0.20, 0.12, 0.02, 0.98)
	_marker_label.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	_marker_label.shaded = false
	_marker_label.position = Vector3(0.0, 2.70, 0.0)
	add_child(_marker_label)


func set_subject(id: String, s_name: String) -> void:
	subject_id = id
	subject_name = s_name


func set_display_name(label_text: String) -> void:
	if _name_label:
		_name_label.text = label_text


func set_labels_visible(vis: bool) -> void:
	_labels_enabled = vis
	if _name_label:
		_name_label.visible = vis
	if _marker_label:
		_marker_label.visible = vis and _marker_enabled


func set_marker_visible(vis: bool) -> void:
	_marker_enabled = vis
	if _marker_label:
		_marker_label.visible = vis and _labels_enabled


func set_label_fade_range(fade_start: float, max_dist: float) -> void:
	_label_fade_start = fade_start
	_label_max_dist = max_dist


func set_walking(walking: bool) -> void:
	_is_walking = walking


func update_npc(player_pos: Vector3, delta: float) -> void:
	_time += delta
	var to_player := Vector2(player_pos.x - global_position.x, player_pos.z - global_position.z)
	var dist := to_player.length()

	# Walking vs idle leg & body motion
	if _is_walking:
		_walk_phase += delta * 7.2
		var leg_swing := sin(_walk_phase) * 0.42
		if _left_leg:
			_left_leg.rotation.x = leg_swing
		if _right_leg:
			_right_leg.rotation.x = -leg_swing
		_body_root.position.y = absf(cos(_walk_phase)) * 0.045
		_head.rotation.x = sin(_walk_phase * 0.5) * 0.03
	else:
		var settle := minf(1.0, delta * 9.0)
		if _left_leg:
			_left_leg.rotation.x = lerpf(_left_leg.rotation.x, 0.0, settle)
		if _right_leg:
			_right_leg.rotation.x = lerpf(_right_leg.rotation.x, 0.0, settle)
		_body_root.position.y = sin(_time * 2.2) * 0.020
		_head.rotation.x = sin(_time * 1.4) * 0.045

	# Distance-aware label scaling & fade (readable mid-range, zero far-distance clutter/overlap)
	if _labels_enabled and _name_label:
		if dist > _label_max_dist:
			_name_label.visible = false
			if _marker_label:
				_marker_label.visible = false
		else:
			var alpha := 1.0
			if dist > _label_fade_start:
				alpha = clampf(1.0 - (dist - _label_fade_start) / maxf(0.1, _label_max_dist - _label_fade_start), 0.0, 1.0)
			_name_label.visible = alpha > 0.04
			if _name_label.visible:
				var l_scale := clampf(0.86 + dist * 0.040, 0.88, 1.32)
				_name_label.scale = Vector3(l_scale, l_scale, l_scale)
				_name_label.modulate.a = alpha
				_name_label.outline_modulate.a = alpha * 0.98
			if _marker_label:
				_marker_label.visible = _marker_enabled and alpha > 0.04
				if _marker_label.visible:
					_marker_label.position.y = 2.70 + sin(_time * 3.6) * 0.085
					var pulse := (1.0 + sin(_time * 3.6) * 0.06) * clampf(0.90 + dist * 0.028, 0.92, 1.24)
					_marker_label.scale = Vector3(pulse, pulse, pulse)
					_marker_label.modulate.a = alpha
					_marker_label.outline_modulate.a = alpha * 0.98

	# Face player smoothly when nearby (if not walking away)
	if not _is_walking:
		var target_yaw := _base_yaw
		if dist < 5.8 and dist > 0.1:
			target_yaw = atan2(to_player.x, to_player.y)
		rotation.y = lerp_angle(rotation.y, target_yaw, minf(1.0, delta * 4.5))

	# Friendly wave when player is close, subtle arm swing when walking
	if dist < 4.4 and not _is_walking:
		_right_arm.rotation.z = lerpf(_right_arm.rotation.z, 2.45 + sin(_time * 7.0) * 0.22, minf(1.0, delta * 7.0))
		_right_arm.rotation.x = lerpf(_right_arm.rotation.x, 0.0, minf(1.0, delta * 7.0))
	elif _is_walking:
		_right_arm.rotation.z = lerpf(_right_arm.rotation.z, 0.06, minf(1.0, delta * 8.0))
		_right_arm.rotation.x = sin(_walk_phase) * 0.36
	else:
		_right_arm.rotation.z = lerpf(_right_arm.rotation.z, 0.08 + sin(_time * 2.0) * 0.04, minf(1.0, delta * 5.0))
		_right_arm.rotation.x = lerpf(_right_arm.rotation.x, 0.0, minf(1.0, delta * 6.0))


func _make_contact_shadow(radius: float) -> MeshInstance3D:
	var img := Image.create(32, 32, false, Image.FORMAT_RGBA8)
	for y in range(32):
		for x in range(32):
			var dx := (float(x) + 0.5) / 16.0 - 1.0
			var dy := (float(y) + 0.5) / 16.0 - 1.0
			var d := sqrt(dx * dx + dy * dy)
			var a := clampf(1.0 - d, 0.0, 1.0)
			a = a * a * 0.36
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


func _mat(color: Color, rough: float, rim_strength: float = 0.0) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.roughness = rough
	if rim_strength > 0.0:
		m.rim_enabled = true
		m.rim = rim_strength
		m.rim_tint = 0.45
	return m


func _sphere(radius: float, mat: Material) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var s := SphereMesh.new()
	s.radius = radius
	s.height = radius * 2.0
	s.radial_segments = 16
	s.rings = 10
	mi.mesh = s
	mi.material_override = mat
	return mi


func _capsule(radius: float, height: float, mat: Material) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var c := CapsuleMesh.new()
	c.radius = radius
	c.height = height
	c.radial_segments = 14
	c.rings = 6
	mi.mesh = c
	mi.material_override = mat
	return mi


func _box(size: Vector3, mat: Material) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var b := BoxMesh.new()
	b.size = size
	mi.mesh = b
	mi.material_override = mat
	return mi
