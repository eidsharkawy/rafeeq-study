extends Node3D
class_name SoccerBall

## Kickable low-poly soccer ball with simple deterministic rolling/bouncing physics,
## goal detection, yard boundary collisions, and soft ground contact shadow.

signal ball_kicked
signal goal_scored(side: String)

const RADIUS := 0.28
const GRAVITY := 18.0
const GROUND_FRICTION := 2.4

var spawn_pos: Vector3 = Vector3(32.0, RADIUS, 0.5)
var yard_min: Vector2 = Vector2(13.2, -17.4)
var yard_max: Vector2 = Vector2(51.4, 18.2)
var pitch_x_min: float = 23.0
var pitch_x_max: float = 41.0
var goal_z_center: float = 0.5
var goal_half_w: float = 1.65
var goal_depth: float = 1.15
var obstacles: Array[Rect2] = [] # XZ rectangles of booths/benches

var vel: Vector3 = Vector3.ZERO
var _mesh: MeshInstance3D
var _shadow: MeshInstance3D
var _kick_cooldown: float = 0.0
var _goal_reset_timer: float = 0.0


func build(center_pos: Vector3) -> void:
	spawn_pos = Vector3(center_pos.x, RADIUS, center_pos.z)
	position = spawn_pos

	var tex := _make_ball_texture()
	var mat := StandardMaterial3D.new()
	mat.albedo_texture = tex
	mat.roughness = 0.42

	_mesh = MeshInstance3D.new()
	var s := SphereMesh.new()
	s.radius = RADIUS
	s.height = RADIUS * 2.0
	s.radial_segments = 18
	s.rings = 12
	_mesh.mesh = s
	_mesh.material_override = mat
	add_child(_mesh)

	_shadow = _make_contact_shadow(RADIUS * 1.35)
	_shadow.top_level = true
	add_child(_shadow)
	_update_shadow()


func kick_in_direction(dir_xz: Vector2, strength: float = 9.5) -> void:
	var n := dir_xz.normalized() if dir_xz.length() > 0.01 else Vector2(1.0, 0.0)
	vel = Vector3(n.x * strength, 3.2, n.y * strength)
	_kick_cooldown = 0.26
	ball_kicked.emit()


func update_ball(player_pos: Vector3, player_vel: Vector3, delta: float) -> void:
	if _kick_cooldown > 0.0:
		_kick_cooldown -= delta

	if _goal_reset_timer > 0.0:
		_goal_reset_timer -= delta
		if _goal_reset_timer <= 0.0:
			position = spawn_pos
			vel = Vector3.ZERO

	# Kick check against student body
	var diff := Vector2(position.x - player_pos.x, position.z - player_pos.z)
	var dist := diff.length()
	if dist < 0.78 and position.y < 1.25 and _kick_cooldown <= 0.0:
		var push_dir := diff.normalized() if dist > 0.01 else Vector2(1.0, 0.0)
		var p_speed := Vector2(player_vel.x, player_vel.z).length()
		var kick_power := clampf(4.6 + p_speed * 1.15, 5.2, 12.8)
		vel.x = push_dir.x * kick_power + player_vel.x * 0.35
		vel.z = push_dir.y * kick_power + player_vel.z * 0.35
		vel.y = clampf(1.8 + p_speed * 0.32, 1.8, 4.4)
		_kick_cooldown = 0.24
		ball_kicked.emit()

	# Gravity & vertical bounce
	if position.y > RADIUS or vel.y > 0.0:
		vel.y -= GRAVITY * delta
	position += vel * delta

	if position.y <= RADIUS:
		position.y = RADIUS
		if vel.y < -1.1:
			vel.y = -vel.y * 0.52
		else:
			vel.y = 0.0
		# Ground rolling friction
		var damp := maxf(0.0, 1.0 - GROUND_FRICTION * delta)
		vel.x *= damp
		vel.z *= damp
		if Vector2(vel.x, vel.z).length() < 0.06:
			vel.x = 0.0
			vel.z = 0.0

	# Roll visual rotation
	var horiz := Vector3(vel.x, 0.0, vel.z)
	var speed := horiz.length()
	if speed > 0.04 and _mesh:
		var axis := Vector3.UP.cross(horiz.normalized())
		if axis.length() > 0.01:
			_mesh.rotate(axis.normalized(), (speed * delta) / RADIUS)

	# Yard perimeter bounce
	if position.x < yard_min.x:
		position.x = yard_min.x
		vel.x = absf(vel.x) * 0.65
	elif position.x > yard_max.x:
		position.x = yard_max.x
		vel.x = -absf(vel.x) * 0.65

	if position.z < yard_min.y:
		position.z = yard_min.y
		vel.z = absf(vel.z) * 0.65
	elif position.z > yard_max.y:
		position.z = yard_max.y
		vel.z = -absf(vel.z) * 0.65

	# Booth / bench AABB rebounds
	for rect in obstacles:
		var closest_x := clampf(position.x, rect.position.x, rect.end.x)
		var closest_z := clampf(position.z, rect.position.y, rect.end.y)
		var dx := position.x - closest_x
		var dz := position.z - closest_z
		var d2 := dx * dx + dz * dz
		if d2 < RADIUS * RADIUS:
			var d := sqrt(maxf(d2, 0.0001))
			var nx := dx / d
			var nz := dz / d
			position.x = closest_x + nx * RADIUS
			position.z = closest_z + nz * RADIUS
			var vn := vel.x * nx + vel.z * nz
			if vn < 0.0:
				vel.x -= 1.65 * vn * nx
				vel.z -= 1.65 * vn * nz

	# Goal detection & net catch (west goal at x < pitch_x_min, east goal at x > pitch_x_max)
	if _goal_reset_timer <= 0.0 and position.y < 2.05 and absf(position.z - goal_z_center) < goal_half_w:
		if position.x < pitch_x_min - 0.15 and position.x > pitch_x_min - goal_depth - 0.4:
			_goal_reset_timer = 2.4
			vel *= 0.25
			goal_scored.emit("west")
		elif position.x > pitch_x_max + 0.15 and position.x < pitch_x_max + goal_depth + 0.4:
			_goal_reset_timer = 2.4
			vel *= 0.25
			goal_scored.emit("east")

	_update_shadow()


func _update_shadow() -> void:
	if _shadow and is_inside_tree():
		_shadow.visible = is_visible_in_tree()
		_shadow.global_position = Vector3(global_position.x, 0.025, global_position.z)
		var h_scale := clampf(1.0 - (position.y - RADIUS) * 0.18, 0.45, 1.0)
		_shadow.scale = Vector3(h_scale, 1.0, h_scale)


func _make_ball_texture() -> ImageTexture:
	var img := Image.create(128, 64, false, Image.FORMAT_RGBA8)
	var white := Color(0.97, 0.97, 0.96)
	var dark := Color(0.14, 0.17, 0.22)
	var teal := Color(0.08, 0.48, 0.42)
	for y in range(64):
		for x in range(128):
			var u := float(x) / 128.0
			var v := float(y) / 64.0
			var gx := absf(fmod(u * 6.0 + (0.5 if int(v * 4.0) % 2 == 0 else 0.0), 1.0) - 0.5)
			var gy := absf(fmod(v * 4.0, 1.0) - 0.5)
			var dist := sqrt(gx * gx + gy * gy)
			if dist < 0.24:
				img.set_pixel(x, y, dark)
			elif dist < 0.28:
				img.set_pixel(x, y, teal)
			else:
				img.set_pixel(x, y, white)
	return ImageTexture.create_from_image(img)


func _make_contact_shadow(radius: float) -> MeshInstance3D:
	var img := Image.create(32, 32, false, Image.FORMAT_RGBA8)
	for y in range(32):
		for x in range(32):
			var dx := (float(x) + 0.5) / 16.0 - 1.0
			var dy := (float(y) + 0.5) / 16.0 - 1.0
			var d := sqrt(dx * dx + dy * dy)
			var a := clampf(1.0 - d, 0.0, 1.0)
			a = a * a * 0.42
			img.set_pixel(x, y, Color(0.04, 0.07, 0.06, a))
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
