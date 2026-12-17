extends Node3D
class_name StarBlasterAim

## Manages 3D floating answer targets in front of the classroom whiteboard,
## crosshair ray-picking & target highlighting, star/confetti projectiles with sparkle trails,
## muzzle star burst, miss sparkle poof, golden correct celebration (with 3D check badge),
## and gentle blue water-splash wrong reaction (with soft Cairo "×" badge).
## Strictly zero violence, zero real weapons, 100% kid-friendly procedural visuals.

signal hovered_target_changed(index: int)
signal projectile_arrived_target(index: int, option_text: String)
signal projectile_missed(world_pos: Vector3)

const TARGET_PALETTE := [
	Color(0.08, 0.56, 0.48), # Rafiq emerald teal
	Color(0.88, 0.42, 0.24), # Warm sunny coral
	Color(0.16, 0.44, 0.80), # Friendly sky-royal blue
	Color(0.56, 0.34, 0.78), # Cheerful violet
]

var _targets: Array[Dictionary] = []
var _projectiles: Array[Dictionary] = []
var _particles: Array[Dictionary] = []
var _hovered_idx: int = -1
var _time: float = 0.0
var _target_plane_z: float = -11.35
var _bold_font: Font
var _particles_allowed: bool = true
var _five_star_mesh: ArrayMesh = null


func setup(bold_font: Font) -> void:
	_bold_font = bold_font


func set_particles_allowed(allowed: bool) -> void:
	_particles_allowed = allowed


func get_target_count() -> int:
	return _targets.size()


func get_hovered_index() -> int:
	return _hovered_idx


func get_option_text(idx: int) -> String:
	if idx >= 0 and idx < _targets.size():
		return str(_targets[idx]["text"])
	return ""


func find_target_index_by_text(text: String) -> int:
	var needle := text.strip_edges()
	for i in range(_targets.size()):
		if str(_targets[i]["text"]).strip_edges() == needle:
			return i
	return -1


func get_target_screen_pos(camera: Camera3D, idx: int) -> Vector2:
	if camera == null or idx < 0 or idx >= _targets.size():
		return Vector2.ZERO
	var root: Node3D = _targets[idx]["root"]
	if not is_instance_valid(root):
		return Vector2.ZERO
	return camera.unproject_position(root.global_position)


func get_aim_world_point(camera: Camera3D, screen_pos: Vector2) -> Vector3:
	if camera == null:
		return Vector3(0.0, 2.0, _target_plane_z)
	var ray_o := camera.project_ray_origin(screen_pos)
	var ray_d := camera.project_ray_normal(screen_pos)
	if absf(ray_d.z) > 0.001:
		var t := (_target_plane_z - ray_o.z) / ray_d.z
		if t > 0.5 and t < 25.0:
			return ray_o + ray_d * t
	return ray_o + ray_d * 6.5


func clear_all() -> void:
	for td in _targets:
		var r: Node3D = td["root"]
		if is_instance_valid(r):
			r.queue_free()
	_targets.clear()

	for pr in _projectiles:
		var n: Node3D = pr["node"]
		if is_instance_valid(n):
			n.queue_free()
		for tr in pr["trail"]:
			if is_instance_valid(tr):
				tr.queue_free()
	_projectiles.clear()

	for pt in _particles:
		var m: Node3D = pt["node"]
		if is_instance_valid(m):
			m.queue_free()
	_particles.clear()

	_hovered_idx = -1


func spawn_targets(anchor: Dictionary, options: Array, is_portrait: bool) -> void:
	clear_all()
	var count := mini(options.size(), 4)
	if count <= 0:
		return

	var center: Vector3 = anchor["target_center"]
	_target_plane_z = center.z

	# Measure longest option text to adapt board width & font cleanly without clipping
	var max_chars := 6
	for i in range(count):
		max_chars = maxi(max_chars, str(options[i]).length())

	var board_w := 1.62 if is_portrait else 1.88
	var board_h := 0.82 if is_portrait else 0.78
	if count == 2:
		board_w = 1.92 if is_portrait else 2.05
		board_h = 0.90 if is_portrait else 0.86
	elif max_chars > 18:
		board_h = 0.92 if is_portrait else 0.88

	# Clean non-overlapping 2-4 target layout for both Desktop 16:9 and Mobile Portrait
	var offsets := _compute_target_offsets(count, is_portrait, board_w, board_h)

	for i in range(count):
		var opt_text := str(options[i])
		var base_color: Color = TARGET_PALETTE[i % TARGET_PALETTE.size()]
		var base_pos := center + offsets[i]
		var target_dict := _create_target_node(i, opt_text, base_color, base_pos, board_w, board_h, is_portrait)
		_targets.append(target_dict)


func _compute_target_offsets(count: int, is_portrait: bool, bw: float, bh: float) -> Array[Vector3]:
	var out: Array[Vector3] = []
	var gap_x := bw + (0.30 if is_portrait else 0.42)
	var gap_y := bh + (0.52 if is_portrait else 0.54)

	if count == 2:
		if is_portrait:
			# Side-by-side or stacked comfortably inside mobile viewport safe band
			out.append(Vector3(0.0, gap_y * 0.52, 0.0))
			out.append(Vector3(0.0, -gap_y * 0.52, 0.0))
		else:
			out.append(Vector3(-gap_x * 0.54, 0.05, 0.0))
			out.append(Vector3(gap_x * 0.54, 0.05, 0.0))
	elif count == 3:
		out.append(Vector3(-gap_x * 0.52, gap_y * 0.48, 0.0))
		out.append(Vector3(gap_x * 0.52, gap_y * 0.48, 0.0))
		out.append(Vector3(0.0, -gap_y * 0.50, 0.08))
	else:
		# 4 targets in a crisp 2x2 grid
		out.append(Vector3(-gap_x * 0.52, gap_y * 0.48, 0.0))
		out.append(Vector3(gap_x * 0.52, gap_y * 0.48, 0.0))
		out.append(Vector3(-gap_x * 0.52, -gap_y * 0.50, 0.06))
		out.append(Vector3(gap_x * 0.52, -gap_y * 0.50, 0.06))
	return out


func _create_target_node(
	idx: int,
	opt_text: String,
	base_color: Color,
	base_pos: Vector3,
	bw: float,
	bh: float,
	is_portrait: bool
) -> Dictionary:
	var root := Node3D.new()
	root.position = base_pos
	root.scale = Vector3(0.05, 0.05, 0.05) # pops in smoothly
	add_child(root)

	# Main rounded-look friendly shield/board body
	var body_mat := StandardMaterial3D.new()
	body_mat.albedo_color = base_color
	body_mat.roughness = 0.36
	body_mat.metallic = 0.08
	body_mat.rim_enabled = true
	body_mat.rim = 0.42
	body_mat.rim_tint = 0.65
	body_mat.emission_enabled = true
	body_mat.emission = base_color.lightened(0.15)
	body_mat.emission_energy_multiplier = 0.14

	var body := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = Vector3(bw, bh, 0.14)
	body.mesh = bm
	body.material_override = body_mat
	body.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(body)

	# Soft inner cream-tinted backing pill frame (creates layered card silhouette)
	var rim_mat := StandardMaterial3D.new()
	rim_mat.albedo_color = Color(0.98, 0.86, 0.36)
	rim_mat.roughness = 0.25
	rim_mat.metallic = 0.35
	rim_mat.emission_enabled = true
	rim_mat.emission = Color(1.0, 0.84, 0.22)
	rim_mat.emission_energy_multiplier = 0.35

	var frame := MeshInstance3D.new()
	var fm := BoxMesh.new()
	fm.size = Vector3(bw + 0.11, bh + 0.11, 0.09)
	frame.mesh = fm
	frame.position = Vector3(0.0, 0.0, -0.025)
	frame.material_override = rim_mat
	frame.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(frame)

	# Decorative side pill bumpers (gives rounded balloon-shield silhouette!)
	for sx in [-bw * 0.5, bw * 0.5]:
		var bumper := MeshInstance3D.new()
		var cyl := CylinderMesh.new()
		cyl.top_radius = 0.075
		cyl.bottom_radius = 0.075
		cyl.height = bh * 0.86
		cyl.radial_segments = 10
		bumper.mesh = cyl
		bumper.position = Vector3(sx, 0.0, 0.0)
		bumper.material_override = body_mat
		bumper.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		root.add_child(bumper)

	# Crisp golden 5-point star emblem perched at top center of the board (with dark 5-point outline for contrast)
	var star_node := Node3D.new()
	star_node.position = Vector3(0.0, bh * 0.5 + 0.14, 0.055)
	root.add_child(star_node)

	var star_mesh := _get_five_point_star_mesh()
	var star_outline_mat := StandardMaterial3D.new()
	star_outline_mat.albedo_color = Color(0.06, 0.20, 0.18)
	star_outline_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	star_outline_mat.cull_mode = BaseMaterial3D.CULL_DISABLED
	var star_outline := MeshInstance3D.new()
	star_outline.mesh = star_mesh
	star_outline.scale = Vector3(1.26, 1.26, 0.72)
	star_outline.position = Vector3(0.0, 0.0, -0.018)
	star_outline.material_override = star_outline_mat
	star_outline.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	star_node.add_child(star_outline)

	var star_mat := StandardMaterial3D.new()
	star_mat.albedo_color = Color(1.0, 0.68, 0.02)
	star_mat.roughness = 0.28
	star_mat.metallic = 0.22
	star_mat.emission_enabled = true
	star_mat.emission = Color(1.0, 0.60, 0.01)
	star_mat.emission_energy_multiplier = 0.65
	star_mat.cull_mode = BaseMaterial3D.CULL_DISABLED
	var star_mi := MeshInstance3D.new()
	star_mi.mesh = star_mesh
	star_mi.material_override = star_mat
	star_mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	star_node.add_child(star_mi)

	# Highlight halo glow ring (visible & pulsing when crosshair hovers over this target!)
	var glow_mat := StandardMaterial3D.new()
	glow_mat.albedo_color = Color(1.0, 0.90, 0.32, 0.0)
	glow_mat.emission_enabled = true
	glow_mat.emission = Color(1.0, 0.86, 0.24)
	glow_mat.emission_energy_multiplier = 1.9
	glow_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	glow_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED

	var glow_ring := MeshInstance3D.new()
	var gm := BoxMesh.new()
	gm.size = Vector3(bw + 0.24, bh + 0.24, 0.04)
	glow_ring.mesh = gm
	glow_ring.position = Vector3(0.0, 0.0, -0.055)
	glow_ring.material_override = glow_mat
	glow_ring.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	glow_ring.visible = false
	root.add_child(glow_ring)

	# Crisp outlined Arabic option text (Cairo Bold, wrapped cleanly so never clipped)
	var lbl := Label3D.new()
	lbl.text = opt_text
	lbl.font = _bold_font
	var fsize := 42 if opt_text.length() <= 10 else (36 if opt_text.length() <= 18 else 30)
	if is_portrait:
		fsize = maxi(28, fsize - 3)
	lbl.font_size = fsize
	lbl.pixel_size = 0.0050
	lbl.width = (bw - 0.16) / lbl.pixel_size
	lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	lbl.modulate = Color(1.0, 0.99, 0.96)
	lbl.outline_size = 11
	lbl.outline_modulate = Color(0.05, 0.11, 0.12, 0.96)
	lbl.shaded = false
	lbl.double_sided = false
	lbl.text_direction = TextServer.DIRECTION_RTL
	lbl.language = "ar"
	lbl.position = Vector3(0.0, 0.0, 0.095)
	root.add_child(lbl)

	# Result badge holder (populated on correct 3D checkmark or wrong soft "×")
	var badge_root := Node3D.new()
	badge_root.position = Vector3(-bw * 0.42, bh * 0.36, 0.14)
	root.add_child(badge_root)

	return {
		"index": idx,
		"text": opt_text,
		"root": root,
		"base_pos": base_pos,
		"base_color": base_color,
		"half_w": bw * 0.5 + 0.14, # generous kid-friendly hit padding
		"half_h": bh * 0.5 + 0.12,
		"body_mat": body_mat,
		"rim_mat": rim_mat,
		"star_mat": star_mat,
		"glow_ring": glow_ring,
		"glow_mat": glow_mat,
		"star_node": star_node,
		"label": lbl,
		"badge_root": badge_root,
		"phase": float(idx) * 1.45,
		"scale_cur": 0.05,
		"state": "idle", # idle | correct | wrong | reveal_correct
		"wobble": 0.0,
	}


func pick_target_at_screen(camera: Camera3D, screen_pos: Vector2) -> int:
	if camera == null or _targets.is_empty():
		return -1
	var ray_o := camera.project_ray_origin(screen_pos)
	var ray_d := camera.project_ray_normal(screen_pos)
	if absf(ray_d.z) < 0.0001:
		return -1

	var best_idx := -1
	var best_dist := 999.0
	for i in range(_targets.size()):
		var td: Dictionary = _targets[i]
		var root: Node3D = td["root"]
		if not is_instance_valid(root):
			continue
		var pos := root.global_position
		var t := (pos.z - ray_o.z) / ray_d.z
		if t <= 0.1:
			continue
		var hit := ray_o + ray_d * t
		var dx := absf(hit.x - pos.x)
		var dy := absf(hit.y - pos.y)
		if dx <= float(td["half_w"]) and dy <= float(td["half_h"]):
			var center_d := Vector2(dx / float(td["half_w"]), dy / float(td["half_h"])).length()
			if center_d < best_dist:
				best_dist = center_d
				best_idx = i
	return best_idx


func update_aim(camera: Camera3D, crosshair_screen: Vector2, delta: float, allow_hover: bool) -> void:
	_time += delta

	var next_hover := pick_target_at_screen(camera, crosshair_screen) if allow_hover else -1
	if next_hover != _hovered_idx:
		_hovered_idx = next_hover
		hovered_target_changed.emit(_hovered_idx)

	# Animate floating targets
	for i in range(_targets.size()):
		var td: Dictionary = _targets[i]
		var root: Node3D = td["root"]
		if not is_instance_valid(root):
			continue
		var base_pos: Vector3 = td["base_pos"]
		var phase: float = float(td["phase"])
		var st: String = str(td["state"])
		var is_hov := (i == _hovered_idx and st == "idle")

		var bob := sin(_time * 2.3 + phase) * 0.065
		var z_push := 0.14 if is_hov else (0.20 if st == "correct" else 0.0)

		var wobble_rot := 0.0
		if float(td["wobble"]) > 0.0:
			td["wobble"] = maxf(0.0, float(td["wobble"]) - delta * 2.2)
			wobble_rot = sin(_time * 26.0) * float(td["wobble"]) * 0.22

		root.position = root.position.lerp(base_pos + Vector3(0.0, bob, z_push), minf(1.0, delta * 10.0))
		root.rotation.z = lerpf(root.rotation.z, wobble_rot, minf(1.0, delta * 14.0))

		var target_scale := 1.11 if is_hov else (1.14 if st == "correct" else (0.94 if st == "wrong" else 1.0))
		td["scale_cur"] = lerpf(float(td["scale_cur"]), target_scale, minf(1.0, delta * 11.0))
		var sc: float = float(td["scale_cur"])
		root.scale = Vector3(sc, sc, sc)

		var star_node: Node3D = td["star_node"]
		var star_mat: StandardMaterial3D = td["star_mat"]
		if is_instance_valid(star_node):
			star_node.rotation.z = sin(_time * 2.4 + phase) * 0.10 if not is_hov else (sin(_time * 5.2) * 0.18)
			var star_sc := 1.15 if (is_hov or st == "correct" or st == "reveal_correct") else 1.0
			star_node.scale = star_node.scale.lerp(Vector3(star_sc, star_sc, star_sc), minf(1.0, delta * 12.0))

		var glow_ring: MeshInstance3D = td["glow_ring"]
		var glow_mat: StandardMaterial3D = td["glow_mat"]
		var body_mat: StandardMaterial3D = td["body_mat"]
		var rim_mat: StandardMaterial3D = td["rim_mat"]
		if st == "idle":
			glow_ring.visible = is_hov
			if is_hov:
				glow_mat.albedo_color = Color(1.0, 0.90, 0.30, 0.56 + sin(_time * 8.0) * 0.16)
				body_mat.emission_energy_multiplier = 0.42
				rim_mat.emission_energy_multiplier = 1.55
				star_mat.emission_energy_multiplier = 0.95
			else:
				body_mat.emission_energy_multiplier = 0.14
				rim_mat.emission_energy_multiplier = 0.35
				star_mat.emission_energy_multiplier = 0.65
		elif st == "correct" or st == "reveal_correct":
			glow_ring.visible = true
			glow_mat.albedo_color = Color(1.0, 0.88, 0.22, 0.72 + sin(_time * 7.5) * 0.18)
			star_mat.emission_energy_multiplier = 1.0
		else:
			glow_ring.visible = false
			star_mat.emission_energy_multiplier = 0.32

	_update_projectiles(delta)
	_update_particles(delta)


func fire_shot(muzzle_pos: Vector3, camera: Camera3D, crosshair_screen: Vector2) -> Dictionary:
	var hit_idx := pick_target_at_screen(camera, crosshair_screen)
	var dest: Vector3
	if hit_idx >= 0:
		var t_root: Node3D = _targets[hit_idx]["root"]
		dest = t_root.global_position + Vector3(0.0, 0.0, 0.12)
	else:
		dest = get_aim_world_point(camera, crosshair_screen)
		dest.z = clampf(dest.z, _target_plane_z - 1.3, _target_plane_z + 0.55)

	# Muzzle golden star flash burst
	_spawn_burst(muzzle_pos, [Color(1.0, 0.90, 0.26), Color(0.42, 0.94, 1.0), Color(1.0, 1.0, 0.92)], 7, 1.8, 0.26, 0.05)

	# Glowing 3D star projectile
	var proj := Node3D.new()
	proj.position = muzzle_pos
	add_child(proj)

	var pmat := StandardMaterial3D.new()
	pmat.albedo_color = Color(1.0, 0.92, 0.30)
	pmat.emission_enabled = true
	pmat.emission = Color(1.0, 0.84, 0.20)
	pmat.emission_energy_multiplier = 2.6
	pmat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED

	var core := MeshInstance3D.new()
	var cs := SphereMesh.new()
	cs.radius = 0.075
	cs.height = 0.15
	cs.radial_segments = 10
	cs.rings = 6
	core.mesh = cs
	core.material_override = pmat
	core.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	proj.add_child(core)

	for rz in [0.0, 60.0, 120.0]:
		var spike := MeshInstance3D.new()
		var sb := BoxMesh.new()
		sb.size = Vector3(0.24, 0.045, 0.045)
		spike.mesh = sb
		spike.rotation_degrees.z = rz
		spike.material_override = pmat
		spike.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		proj.add_child(spike)

	# Colorful sparkle trail beads following behind the projectile
	var trail: Array[Node3D] = []
	var trail_cols := [Color(1.0, 0.86, 0.24), Color(0.36, 0.92, 1.0), Color(0.98, 0.50, 0.62), Color(0.45, 0.92, 0.60)]
	for ti in range(4):
		var bead := MeshInstance3D.new()
		var bs := SphereMesh.new()
		var r := 0.052 - float(ti) * 0.008
		bs.radius = r
		bs.height = r * 2.0
		bs.radial_segments = 8
		bs.rings = 5
		bead.mesh = bs
		var bm := StandardMaterial3D.new()
		bm.albedo_color = trail_cols[ti]
		bm.emission_enabled = true
		bm.emission = trail_cols[ti]
		bm.emission_energy_multiplier = 2.1
		bm.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		bead.material_override = bm
		bead.position = muzzle_pos
		bead.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		add_child(bead)
		trail.append(bead)

	_projectiles.append({
		"node": proj,
		"trail": trail,
		"start": muzzle_pos,
		"end": dest,
		"t": 0.0,
		"duration": 0.18,
		"hit_idx": hit_idx,
		"option_text": get_option_text(hit_idx),
	})

	return {
		"will_hit_target": hit_idx >= 0,
		"target_index": hit_idx,
		"option_text": get_option_text(hit_idx),
		"aim_point": dest,
	}


func show_correct_reaction(target_idx: int) -> void:
	if target_idx < 0 or target_idx >= _targets.size():
		return
	var td: Dictionary = _targets[target_idx]
	td["state"] = "correct"
	var body_mat: StandardMaterial3D = td["body_mat"]
	var rim_mat: StandardMaterial3D = td["rim_mat"]
	body_mat.albedo_color = Color(0.10, 0.68, 0.42)
	body_mat.emission = Color(0.20, 0.88, 0.52)
	body_mat.emission_energy_multiplier = 0.65
	rim_mat.albedo_color = Color(1.0, 0.86, 0.18)
	rim_mat.emission = Color(1.0, 0.84, 0.18)
	rim_mat.emission_energy_multiplier = 2.2

	_add_3d_check_badge(td["badge_root"])

	var root: Node3D = td["root"]
	if is_instance_valid(root):
		var p_count := 34 if _particles_allowed else 14
		_spawn_burst(
			root.global_position + Vector3(0.0, 0.0, 0.25),
			[Color(1.0, 0.86, 0.14), Color(0.18, 0.90, 0.54), Color(0.32, 0.86, 1.0), Color(1.0, 0.50, 0.38), Color(1.0, 0.98, 0.82)],
			p_count,
			5.0,
			1.30,
			0.115
		)


func show_wrong_reaction(hit_idx: int, correct_text: String) -> void:
	if hit_idx >= 0 and hit_idx < _targets.size():
		var td: Dictionary = _targets[hit_idx]
		td["state"] = "wrong"
		td["wobble"] = 1.0
		var body_mat: StandardMaterial3D = td["body_mat"]
		var rim_mat: StandardMaterial3D = td["rim_mat"]
		body_mat.albedo_color = Color(0.46, 0.54, 0.62)
		body_mat.emission_energy_multiplier = 0.05
		rim_mat.albedo_color = Color(0.62, 0.72, 0.84)
		rim_mat.emission_energy_multiplier = 0.15

		_add_soft_x_badge(td["badge_root"])

		var root: Node3D = td["root"]
		if is_instance_valid(root):
			var p_count := 16 if _particles_allowed else 8
			# Gentle blue water-splash droplets!
			_spawn_burst(
				root.global_position + Vector3(0.0, 0.0, 0.2),
				[Color(0.35, 0.78, 0.98), Color(0.56, 0.88, 1.0), Color(0.84, 0.96, 1.0)],
				p_count,
				3.2,
				0.78,
				0.075
			)

	# Gently highlight the true answer using server's returned correctAnswer only
	var c_idx := find_target_index_by_text(correct_text)
	if c_idx >= 0 and c_idx != hit_idx:
		var ctd: Dictionary = _targets[c_idx]
		ctd["state"] = "reveal_correct"
		var cbm: StandardMaterial3D = ctd["body_mat"]
		var crm: StandardMaterial3D = ctd["rim_mat"]
		cbm.albedo_color = Color(0.12, 0.64, 0.42)
		cbm.emission = Color(0.24, 0.84, 0.52)
		cbm.emission_energy_multiplier = 0.45
		crm.albedo_color = Color(1.0, 0.86, 0.20)
		crm.emission_energy_multiplier = 1.6
		_add_3d_check_badge(ctd["badge_root"])


func _add_3d_check_badge(parent: Node3D) -> void:
	if not is_instance_valid(parent):
		return
	for c in parent.get_children():
		c.queue_free()

	var disc_mat := StandardMaterial3D.new()
	disc_mat.albedo_color = Color(1.0, 0.84, 0.16)
	disc_mat.emission_enabled = true
	disc_mat.emission = Color(1.0, 0.82, 0.16)
	disc_mat.emission_energy_multiplier = 1.4
	disc_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED

	var disc := MeshInstance3D.new()
	var cm := CylinderMesh.new()
	cm.top_radius = 0.20
	cm.bottom_radius = 0.20
	cm.height = 0.05
	cm.radial_segments = 16
	disc.mesh = cm
	disc.rotation_degrees.x = 90.0
	disc.material_override = disc_mat
	disc.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	parent.add_child(disc)

	# Crisp 3D checkmark made of two angled white-emerald bars (never relies on missing font glyphs!)
	var chk_mat := StandardMaterial3D.new()
	chk_mat.albedo_color = Color(0.05, 0.36, 0.22)
	chk_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED

	var short_arm := MeshInstance3D.new()
	var sb := BoxMesh.new()
	sb.size = Vector3(0.11, 0.045, 0.04)
	short_arm.mesh = sb
	short_arm.position = Vector3(-0.045, -0.025, 0.035)
	short_arm.rotation_degrees.z = -45.0
	short_arm.material_override = chk_mat
	short_arm.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	parent.add_child(short_arm)

	var long_arm := MeshInstance3D.new()
	var lb := BoxMesh.new()
	lb.size = Vector3(0.20, 0.045, 0.04)
	long_arm.mesh = lb
	long_arm.position = Vector3(0.042, 0.015, 0.035)
	long_arm.rotation_degrees.z = 48.0
	long_arm.material_override = chk_mat
	long_arm.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	parent.add_child(long_arm)


func _add_soft_x_badge(parent: Node3D) -> void:
	if not is_instance_valid(parent):
		return
	for c in parent.get_children():
		c.queue_free()

	var disc_mat := StandardMaterial3D.new()
	disc_mat.albedo_color = Color(0.55, 0.76, 0.94)
	disc_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED

	var disc := MeshInstance3D.new()
	var cm := CylinderMesh.new()
	cm.top_radius = 0.18
	cm.bottom_radius = 0.18
	cm.height = 0.04
	cm.radial_segments = 16
	disc.mesh = cm
	disc.rotation_degrees.x = 90.0
	disc.material_override = disc_mat
	disc.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	parent.add_child(disc)

	# Cairo-native "×" (verified present at U+00D7)
	var x_lbl := Label3D.new()
	x_lbl.text = "×"
	x_lbl.font = _bold_font
	x_lbl.font_size = 64
	x_lbl.pixel_size = 0.0052
	x_lbl.modulate = Color(1.0, 1.0, 1.0)
	x_lbl.outline_size = 8
	x_lbl.outline_modulate = Color(0.14, 0.28, 0.44, 0.95)
	x_lbl.shaded = false
	x_lbl.position = Vector3(0.0, 0.0, 0.04)
	parent.add_child(x_lbl)


func _update_projectiles(delta: float) -> void:
	var keep: Array[Dictionary] = []
	for pr in _projectiles:
		pr["t"] = float(pr["t"]) + delta / float(pr["duration"])
		var t: float = clampf(float(pr["t"]), 0.0, 1.0)
		var start_p: Vector3 = pr["start"]
		var end_p: Vector3 = pr["end"]
		var pos := start_p.lerp(end_p, t) + Vector3(0.0, sin(t * PI) * 0.24, 0.0)

		var node: Node3D = pr["node"]
		if is_instance_valid(node):
			node.position = pos
			node.rotation.z += delta * 14.0
			node.rotation.y += delta * 9.0

		var trail: Array = pr["trail"]
		for ti in range(trail.size()):
			var tt := clampf(t - float(ti + 1) * 0.085, 0.0, 1.0)
			var tp := start_p.lerp(end_p, tt) + Vector3(0.0, sin(tt * PI) * 0.24, 0.0)
			var b: Node3D = trail[ti]
			if is_instance_valid(b):
				b.position = tp

		if t >= 1.0:
			if is_instance_valid(node):
				node.queue_free()
			for b in trail:
				if is_instance_valid(b):
					b.queue_free()
			var hit_idx: int = int(pr["hit_idx"])
			if hit_idx >= 0:
				# Small impact star pop right on target before grading feedback
				_spawn_burst(end_p, [Color(1.0, 0.90, 0.28), Color(0.45, 0.94, 1.0), Color(1.0, 1.0, 0.94)], 10, 2.8, 0.42, 0.06)
				projectile_arrived_target.emit(hit_idx, str(pr["option_text"]))
			else:
				# Miss in empty space: cheerful sparkle poof, zero penalty!
				_spawn_burst(end_p, [Color(1.0, 0.88, 0.30), Color(0.50, 0.92, 1.0), Color(0.96, 0.62, 0.88)], 12, 2.5, 0.55, 0.065)
				projectile_missed.emit(end_p)
		else:
			keep.append(pr)
	_projectiles = keep


func _spawn_burst(origin: Vector3, colors: Array, count: int, speed: float, lifetime: float, size: float) -> void:
	var rng := RandomNumberGenerator.new()
	rng.randomize()
	for i in range(count):
		var col: Color = colors[i % colors.size()]
		var mat := StandardMaterial3D.new()
		mat.albedo_color = col
		mat.emission_enabled = true
		mat.emission = col
		mat.emission_energy_multiplier = 1.85
		mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED

		var mi := MeshInstance3D.new()
		if i % 2 == 0:
			var bm := BoxMesh.new()
			bm.size = Vector3(size * 1.4, size * 0.7, size * 0.4)
			mi.mesh = bm
		else:
			var sm := SphereMesh.new()
			sm.radius = size * 0.6
			sm.height = size * 1.2
			sm.radial_segments = 6
			sm.rings = 4
			mi.mesh = sm
		mi.material_override = mat
		mi.position = origin
		mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		add_child(mi)

		var dir := Vector3(
			rng.randf_range(-1.0, 1.0),
			rng.randf_range(-0.3, 1.15),
			rng.randf_range(-0.4, 0.9)
		).normalized()
		_particles.append({
			"node": mi,
			"vel": dir * rng.randf_range(speed * 0.45, speed),
			"life": lifetime * rng.randf_range(0.7, 1.1),
			"age": 0.0,
			"spin": Vector3(rng.randf_range(-8.0, 8.0), rng.randf_range(-8.0, 8.0), rng.randf_range(-8.0, 8.0)),
		})


func _get_five_point_star_mesh() -> ArrayMesh:
	if _five_star_mesh != null:
		return _five_star_mesh

	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)

	var outer_r := 0.168
	var inner_r := 0.068
	var edge_z := 0.014
	var apex_z := 0.036

	var ring_f: Array[Vector3] = []
	var ring_b: Array[Vector3] = []
	for i in range(10):
		var ang := PI * 0.5 - float(i) * (TAU / 10.0)
		var r := outer_r if i % 2 == 0 else inner_r
		var x := cos(ang) * r
		var y := sin(ang) * r
		ring_f.append(Vector3(x, y, edge_z))
		ring_b.append(Vector3(x, y, -edge_z))

	var c_front := Vector3(0.0, 0.0, apex_z)
	var c_back := Vector3(0.0, 0.0, -apex_z)

	for i in range(10):
		var j := (i + 1) % 10
		# Front faceted triangle (CW viewed from +Z -> front-facing normal +Z)
		st.add_vertex(c_front)
		st.add_vertex(ring_f[i])
		st.add_vertex(ring_f[j])
		# Back faceted triangle
		st.add_vertex(c_back)
		st.add_vertex(ring_b[j])
		st.add_vertex(ring_b[i])
		# Side rim quad (2 triangles)
		st.add_vertex(ring_f[i])
		st.add_vertex(ring_b[i])
		st.add_vertex(ring_b[j])
		st.add_vertex(ring_f[i])
		st.add_vertex(ring_b[j])
		st.add_vertex(ring_f[j])

	st.generate_normals()
	_five_star_mesh = st.commit()
	return _five_star_mesh


func _update_particles(delta: float) -> void:
	var keep: Array[Dictionary] = []
	for pt in _particles:
		pt["age"] = float(pt["age"]) + delta
		var life: float = float(pt["life"])
		var n: Node3D = pt["node"]
		if float(pt["age"]) >= life or not is_instance_valid(n):
			if is_instance_valid(n):
				n.queue_free()
			continue
		var vel: Vector3 = pt["vel"]
		vel.y -= 5.8 * delta
		pt["vel"] = vel
		n.position += vel * delta
		var spin: Vector3 = pt["spin"]
		n.rotation += spin * delta
		var k := clampf(1.0 - float(pt["age"]) / life, 0.01, 1.0)
		n.scale = Vector3(k, k, k)
		keep.append(pt)
	_particles = keep
