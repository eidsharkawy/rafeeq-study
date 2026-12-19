extends Node3D
class_name CaveMonster

## Mini mistake-cave monster («وحش كهف الأخطاء»): a cute-scary procedural
## blob with horns and big eyes, holding the cave question sign. A correct
## cave answer tames it: it turns light-coloured, grows a heart, and then
## follows the player around the lab as a pet. Zero assets, all code.

var tamed: bool = false

var _body_mat: StandardMaterial3D
var _belly_mat: StandardMaterial3D
var _body_root: Node3D
var _eye_l: MeshInstance3D
var _eye_r: MeshInstance3D
var _heart: Node3D
var _sign_label: Label3D
var _time: float = 0.0
var _follow_target: Node3D = null
var _hop_phase: float = 0.0


func build(font: Font, sign_text: String = "؟") -> void:
	_body_root = Node3D.new()
	add_child(_body_root)

	_body_mat = _mat(Color(0.36, 0.30, 0.52), 0.62, 0.30) # dusky violet (wild)
	_belly_mat = _mat(Color(0.62, 0.56, 0.78), 0.66, 0.20)

	# Blob body + belly
	_sphere(_body_root, 0.52, _body_mat, Vector3(0.0, 0.55, 0.0), Vector3(1.0, 0.92, 0.95))
	_sphere(_body_root, 0.34, _belly_mat, Vector3(0.0, 0.42, 0.30), Vector3(1.0, 0.85, 0.55))
	# Feet
	_sphere(_body_root, 0.16, _body_mat, Vector3(-0.24, 0.09, 0.10), Vector3(1.15, 0.5, 1.35))
	_sphere(_body_root, 0.16, _body_mat, Vector3(0.24, 0.09, 0.10), Vector3(1.15, 0.5, 1.35))
	# Horns (cute-scary)
	for sx in [-1.0, 1.0]:
		var horn := _cone(_body_root, 0.0, 0.09, 0.30, _mat(Color(0.92, 0.88, 0.78), 0.5), Vector3(0.30 * sx, 1.06, 0.0))
		horn.rotation_degrees.z = -18.0 * sx
	# Spikes along the back
	for i in range(3):
		var spike := _cone(_body_root, 0.0, 0.07, 0.20, _belly_mat, Vector3(0.0, 1.02 - float(i) * 0.05, -0.18 - float(i) * 0.14))
		spike.rotation_degrees.x = -18.0
	# Eyes (big, googly)
	var white := _mat(Color.WHITE, 0.18)
	var pupil := _mat(Color(0.07, 0.06, 0.10), 0.15)
	_eye_l = _sphere(_body_root, 0.115, white, Vector3(-0.17, 0.78, 0.42))
	_eye_r = _sphere(_body_root, 0.115, white, Vector3(0.17, 0.78, 0.42))
	_sphere(_body_root, 0.055, pupil, Vector3(-0.17, 0.78, 0.52))
	_sphere(_body_root, 0.055, pupil, Vector3(0.17, 0.78, 0.52))
	# Little fang mouth
	var mouth := MeshInstance3D.new()
	var mouth_mesh := BoxMesh.new()
	mouth_mesh.size = Vector3(0.20, 0.035, 0.03)
	mouth.mesh = mouth_mesh
	mouth.material_override = _mat(Color(0.16, 0.10, 0.20), 0.5)
	mouth.position = Vector3(0.0, 0.52, 0.50)
	_body_root.add_child(mouth)
	var fang := _cone(_body_root, 0.035, 0.0, 0.09, _mat(Color.WHITE, 0.3), Vector3(0.05, 0.47, 0.50))
	fang.rotation_degrees.x = 180.0
	# Arms
	for sx in [-1.0, 1.0]:
		var arm := _capsule(_body_root, 0.085, 0.34, _body_mat, Vector3(0.52 * sx, 0.55, 0.05))
		arm.rotation_degrees.z = 38.0 * sx

	# Question sign on a stick (hidden once tamed)
	var stick := MeshInstance3D.new()
	var stick_mesh := CylinderMesh.new()
	stick_mesh.top_radius = 0.03
	stick_mesh.bottom_radius = 0.03
	stick_mesh.height = 0.85
	stick_mesh.radial_segments = 8
	stick.mesh = stick_mesh
	stick.material_override = _mat(Color(0.42, 0.30, 0.18), 0.8)
	stick.position = Vector3(0.62, 0.75, 0.10)
	stick.rotation_degrees.z = -12.0
	add_child(stick)
	_sign_label = Label3D.new()
	_sign_label.text = sign_text
	_sign_label.font = font
	_sign_label.font_size = 72
	_sign_label.pixel_size = 0.006
	_sign_label.modulate = Color(1.0, 0.87, 0.35)
	_sign_label.outline_size = 14
	_sign_label.outline_modulate = Color(0.05, 0.04, 0.10, 0.98)
	_sign_label.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	_sign_label.shaded = false
	_sign_label.position = Vector3(0.74, 1.42, 0.10)
	add_child(_sign_label)

	# Heart (tamed only)
	_heart = Node3D.new()
	_heart.visible = false
	_heart.position = Vector3(0.0, 1.30, 0.0)
	add_child(_heart)
	var heart_mat := _mat(Color(0.96, 0.36, 0.48), 0.35, 0.55)
	_sphere(_heart, 0.085, heart_mat, Vector3(-0.07, 0.05, 0.0))
	_sphere(_heart, 0.085, heart_mat, Vector3(0.07, 0.05, 0.0))
	var tip := _cone(_heart, 0.115, 0.0, 0.17, heart_mat, Vector3(0.0, -0.05, 0.0))
	tip.rotation_degrees.x = 180.0

	# Soft collider so the player does not walk through it (wild state)
	var col_body := StaticBody3D.new()
	col_body.name = "MonsterCollider"
	var col_shape := CollisionShape3D.new()
	var cyl := CylinderShape3D.new()
	cyl.radius = 0.5
	cyl.height = 1.2
	col_shape.shape = cyl
	col_shape.position = Vector3(0.0, 0.6, 0.0)
	col_body.add_child(col_shape)
	add_child(col_body)


## Correct cave answer: turn friendly — light colours, heart, follow mode.
func tame(target: Node3D) -> void:
	tamed = true
	_follow_target = target
	if _body_mat:
		_body_mat.albedo_color = Color(0.98, 0.76, 0.62) # warm peach
		_body_mat.emission_enabled = true
		_body_mat.emission = Color(0.98, 0.62, 0.50)
		_body_mat.emission_energy_multiplier = 0.25
	if _belly_mat:
		_belly_mat.albedo_color = Color(1.0, 0.92, 0.82)
	if _heart:
		_heart.visible = true
	if _sign_label:
		_sign_label.visible = false
	var col := get_node_or_null("MonsterCollider")
	if col:
		col.queue_free()


func set_follow_target(target: Node3D) -> void:
	_follow_target = target
	if not tamed:
		tamed = true
		if _heart:
			_heart.visible = true
		if _sign_label:
			_sign_label.visible = false


func _process(delta: float) -> void:
	_time += delta
	if not _body_root:
		return
	if tamed and _follow_target and is_instance_valid(_follow_target):
		var to: Vector3 = _follow_target.global_position - global_position
		to.y = 0.0
		var dist := to.length()
		if dist > 1.7:
			var dir := to / dist
			global_position += dir * minf(3.4 * delta, dist - 1.55)
			rotation.y = lerp_angle(rotation.y, atan2(dir.x, dir.z), minf(1.0, delta * 8.0))
			_hop_phase += delta * 10.0
			_body_root.position.y = absf(sin(_hop_phase)) * 0.12
		else:
			_body_root.position.y = sin(_time * 2.6) * 0.03
		if _heart:
			_heart.scale = Vector3.ONE * (1.0 + sin(_time * 5.0) * 0.12)
	else:
		# Wild idle: slow breathing sway + occasional blink squash
		_body_root.position.y = sin(_time * 1.8) * 0.035
		_body_root.rotation.y = sin(_time * 0.6) * 0.16
		var blink := 1.0
		if fmod(_time, 3.7) > 3.52:
			blink = 0.25
		if _eye_l:
			_eye_l.scale.y = blink
		if _eye_r:
			_eye_r.scale.y = blink


func _mat(color: Color, rough: float, rim: float = 0.0) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.roughness = rough
	if rim > 0.0:
		m.rim_enabled = true
		m.rim = rim
		m.rim_tint = 0.45
	return m


func _sphere(parent: Node3D, r: float, material: Material, pos: Vector3, scl: Vector3 = Vector3.ONE) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var s := SphereMesh.new()
	s.radius = r
	s.height = r * 2.0
	s.radial_segments = 16
	s.rings = 10
	mi.mesh = s
	mi.material_override = material
	mi.position = pos
	mi.scale = scl
	parent.add_child(mi)
	return mi


func _capsule(parent: Node3D, r: float, h: float, material: Material, pos: Vector3) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var c := CapsuleMesh.new()
	c.radius = r
	c.height = h
	c.radial_segments = 12
	c.rings = 6
	mi.mesh = c
	mi.material_override = material
	mi.position = pos
	parent.add_child(mi)
	return mi


func _cone(parent: Node3D, top_r: float, bottom_r: float, h: float, material: Material, pos: Vector3) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var c := CylinderMesh.new()
	c.top_radius = top_r
	c.bottom_radius = bottom_r
	c.height = h
	c.radial_segments = 12
	mi.mesh = c
	mi.material_override = material
	mi.position = pos
	parent.add_child(mi)
	return mi
