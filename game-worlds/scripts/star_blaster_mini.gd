extends Node3D
class_name StarBlasterMini

## Simplified «بلاستر النجوم» (star_blaster_aim pattern from game3d, shrunk
## for the science lab): floating answer targets on posts in front of the
## active station, a crosshair that follows mouse/touch over the aim plane,
## and a friendly golden star projectile. Zero violence — a toy star wand.
## The caller owns grading: this class only reports which option was hit.

signal target_hit(index: int, option_text: String)
signal projectile_missed(world_pos: Vector3)
signal hovered_changed(index: int)

const PALETTE: Array[Color] = [
	Color(0.08, 0.56, 0.48),
	Color(0.88, 0.42, 0.24),
	Color(0.16, 0.44, 0.80),
	Color(0.56, 0.34, 0.78),
]

var _font: Font
var _targets: Array[Dictionary] = [] # {root, plate, mat, text}
var _projectiles: Array[Dictionary] = [] # {node, from, to, t, dur, idx, text}
var _sparks: Array[Dictionary] = [] # {node, vel, life}
var _hovered: int = -1
var _plane_z: float = 0.0
var _time: float = 0.0
var particles_allowed: bool = true


func setup(font: Font) -> void:
	_font = font


func get_target_count() -> int:
	return _targets.size()


func get_hovered_index() -> int:
	return _hovered


func get_option_text(idx: int) -> String:
	if idx >= 0 and idx < _targets.size():
		return str(_targets[idx]["text"])
	return ""


func clear_all() -> void:
	for td in _targets:
		var r: Node = td["root"]
		if is_instance_valid(r):
			r.queue_free()
	_targets.clear()
	for pr in _projectiles:
		var n: Node = pr["node"]
		if is_instance_valid(n):
			n.queue_free()
	_projectiles.clear()
	for sp in _sparks:
		var n2: Node = sp["node"]
		if is_instance_valid(n2):
			n2.queue_free()
	_sparks.clear()
	_hovered = -1


## Spawn up to 4 targets in a gentle arc around `center`, facing +Z
## (toward the student/camera standing at larger z).
func spawn_targets(center: Vector3, options: Array) -> void:
	clear_all()
	_plane_z = center.z
	var count := mini(options.size(), 4)
	if count <= 0:
		return
	var spacing := 2.05
	var start_x := center.x - spacing * float(count - 1) * 0.5
	for i in range(count):
		var root := Node3D.new()
		root.position = Vector3(start_x + spacing * float(i), center.y + sin(float(i) * 1.3) * 0.10, center.z)
		add_child(root)
		var col: Color = PALETTE[i % PALETTE.size()]
		# Post
		var post := MeshInstance3D.new()
		var post_mesh := CylinderMesh.new()
		post_mesh.top_radius = 0.05
		post_mesh.bottom_radius = 0.07
		post_mesh.height = 1.05
		post_mesh.radial_segments = 10
		post.mesh = post_mesh
		post.material_override = _mat(col.darkened(0.25), 0.6)
		post.position = Vector3(0.0, -0.85, 0.0)
		root.add_child(post)
		# Plate (rounded-look box) with emissive rim material we can flash
		var plate_mat := StandardMaterial3D.new()
		plate_mat.albedo_color = col
		plate_mat.roughness = 0.42
		plate_mat.emission_enabled = true
		plate_mat.emission = col
		plate_mat.emission_energy_multiplier = 0.35
		var plate := MeshInstance3D.new()
		var plate_mesh := BoxMesh.new()
		plate_mesh.size = Vector3(1.78, 0.78, 0.12)
		plate.mesh = plate_mesh
		plate.material_override = plate_mat
		root.add_child(plate)
		# Option text
		var label := Label3D.new()
		label.text = str(options[i])
		label.font = _font
		label.font_size = 44
		label.pixel_size = 0.0048
		label.modulate = Color.WHITE
		label.outline_size = 10
		label.outline_modulate = Color(0.03, 0.10, 0.10, 0.95)
		label.billboard = BaseMaterial3D.BILLBOARD_DISABLED
		label.shaded = false
		label.text_direction = TextServer.DIRECTION_RTL
		label.language = "ar"
		label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		label.width = 340.0
		label.position = Vector3(0.0, 0.0, 0.085)
		root.add_child(label)
		_targets.append({ "root": root, "mat": plate_mat, "text": str(options[i]), "base_y": root.position.y })


## World point on the target plane for a screen position (crosshair).
func aim_world_point(camera: Camera3D, screen_pos: Vector2) -> Vector3:
	if camera == null:
		return Vector3(0.0, 2.0, _plane_z)
	var o := camera.project_ray_origin(screen_pos)
	var d := camera.project_ray_normal(screen_pos)
	if absf(d.z) > 0.001:
		var t := (_plane_z - o.z) / d.z
		if t > 0.4 and t < 30.0:
			return o + d * t
	return o + d * 7.0


func update_hover(camera: Camera3D, screen_pos: Vector2) -> int:
	if camera == null or _targets.is_empty():
		return _hovered
	var wp := aim_world_point(camera, screen_pos)
	var best := -1
	var best_dist := 1.15
	for i in range(_targets.size()):
		var root: Node3D = _targets[i]["root"]
		var dist := Vector2(wp.x - root.global_position.x, wp.y - root.global_position.y).length()
		if dist < best_dist:
			best_dist = dist
			best = i
	if best != _hovered:
		_hovered = best
		hovered_changed.emit(best)
	return _hovered


## Fire a golden star from `from` at the hovered target (or at the aim
## point on a miss). Returns true when a shot was launched.
func fire(from: Vector3, camera: Camera3D, screen_pos: Vector2) -> bool:
	if camera == null:
		return false
	var wp := aim_world_point(camera, screen_pos)
	var idx := _hovered
	var node := _make_star(0.16)
	node.global_position = from
	add_child(node)
	_projectiles.append({
		"node": node, "from": from, "to": wp, "t": 0.0, "dur": 0.34,
		"idx": idx, "text": get_option_text(idx),
	})
	return true


func burst(pos: Vector3, color: Color) -> void:
	if not particles_allowed:
		return
	for i in range(10):
		var n := _make_star(0.07)
		n.global_position = pos
		add_child(n)
		var ang := TAU * float(i) / 10.0
		_sparks.append({
			"node": n,
			"vel": Vector3(cos(ang) * 1.6, 1.4 + sin(ang) * 0.8, sin(ang) * 0.5),
			"life": 0.55,
		})


func _process(delta: float) -> void:
	_time += delta
	for i in range(_targets.size()):
		var td := _targets[i]
		var root: Node3D = td["root"]
		if is_instance_valid(root):
			root.position.y = float(td["base_y"]) + sin(_time * 2.0 + float(i) * 1.3) * 0.07
		var m: StandardMaterial3D = td["mat"]
		m.emission_energy_multiplier = 1.55 if i == _hovered else 0.35
	# Projectiles
	var done_proj: Array[int] = []
	for i in range(_projectiles.size()):
		var pr := _projectiles[i]
		pr["t"] = float(pr["t"]) + delta
		var k: float = clampf(float(pr["t"]) / float(pr["dur"]), 0.0, 1.0)
		var node: Node3D = pr["node"]
		if is_instance_valid(node):
			var from: Vector3 = pr["from"]
			var to: Vector3 = pr["to"]
			node.global_position = from.lerp(to, k) + Vector3(0.0, sin(k * PI) * 0.35, 0.0)
			node.rotation.z += delta * 9.0
		if k >= 1.0:
			done_proj.append(i)
	done_proj.reverse()
	for i in done_proj:
		var pr2 := _projectiles[i]
		var node2: Node = pr2["node"]
		var idx := int(pr2["idx"])
		var to2: Vector3 = pr2["to"]
		if is_instance_valid(node2):
			node2.queue_free()
		_projectiles.remove_at(i)
		if idx >= 0:
			burst(to2, Color(1.0, 0.84, 0.25))
			target_hit.emit(idx, str(pr2["text"]))
		else:
			projectile_missed.emit(to2)
	# Sparks
	var done_sparks: Array[int] = []
	for i in range(_sparks.size()):
		var sp := _sparks[i]
		sp["life"] = float(sp["life"]) - delta
		var sn: Node3D = sp["node"]
		if is_instance_valid(sn):
			var vel: Vector3 = sp["vel"]
			vel.y -= 3.4 * delta
			sp["vel"] = vel
			sn.global_position += vel * delta
			sn.rotation.z += delta * 7.0
		if float(sp["life"]) <= 0.0:
			done_sparks.append(i)
	done_sparks.reverse()
	for i in done_sparks:
		var sn2: Node = _sparks[i]["node"]
		if is_instance_valid(sn2):
			sn2.queue_free()
		_sparks.remove_at(i)


func _make_star(r: float) -> Node3D:
	var root := Node3D.new()
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color(1.0, 0.84, 0.16)
	mat.emission_enabled = true
	mat.emission = Color(1.0, 0.76, 0.10)
	mat.emission_energy_multiplier = 1.5
	mat.roughness = 0.2
	var core := MeshInstance3D.new()
	var sphere := SphereMesh.new()
	sphere.radius = r * 0.55
	sphere.height = r * 1.1
	sphere.radial_segments = 12
	sphere.rings = 8
	core.mesh = sphere
	core.material_override = mat
	core.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(core)
	for rot_z in [0.0, 60.0, 120.0]:
		var ray := MeshInstance3D.new()
		var box := BoxMesh.new()
		box.size = Vector3(r * 1.7, r * 0.36, r * 0.36)
		ray.mesh = box
		ray.material_override = mat
		ray.rotation_degrees.z = rot_z
		ray.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		root.add_child(ray)
	return root


func _mat(color: Color, rough: float) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.roughness = rough
	return m
